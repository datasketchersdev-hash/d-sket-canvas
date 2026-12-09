// IMPORTANT: Sentry instrumentation must be the very first import.
// @sentry/nestjs requires this to be loaded before any NestJS modules
// so that OpenTelemetry patches are applied before any code runs.
import './instrument';

import { NestFactory } from '@nestjs/core';
import { ValidationPipe, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { ExpressAdapter, type NestExpressApplication } from '@nestjs/platform-express';
import type { Request, Response, NextFunction } from 'express';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import { WINSTON_MODULE_NEST_PROVIDER } from 'nest-winston';
import helmet from 'helmet';
import * as cookieParser from 'cookie-parser';

import { cleanupOpenApiDoc } from 'nestjs-zod';
import { AppModule } from './app.module';
import { HttpExceptionFilter } from './common/filters/http-exception.filter';
import { LoggingInterceptor } from './common/interceptors/logging.interceptor';
import { AppConfiguration } from './common/config/configuration';
import { RedisIoAdapter } from './adapters/redis.adapter';

async function bootstrap(): Promise<void> {
  const logger = new Logger('Bootstrap');

  // Create NestJS application
  const adapter = new ExpressAdapter();
  const app = await NestFactory.create<NestExpressApplication>(AppModule, adapter, {
    bufferLogs: true,
    rawBody: true, // Required for Channel Talk webhook HMAC-SHA256 signature verification
  });

  // Use Winston logger
  app.useLogger(app.get(WINSTON_MODULE_NEST_PROVIDER));

  // Setup Redis adapter for WebSocket
  const redisIoAdapter = new RedisIoAdapter(app);
  try {
    await redisIoAdapter.connectToRedis();
    app.useWebSocketAdapter(redisIoAdapter);
    logger.log('Redis WebSocket adapter initialized');
  } catch (error) {
    logger.warn('Failed to connect Redis adapter, using default in-memory adapter');
    logger.warn(`Redis adapter error: ${error instanceof Error ? error.message : error}`);
  }

  // Get configuration
  const configService = app.get(ConfigService);
  const config = {
    nodeEnv: configService.get<string>('nodeEnv', 'development'),
    port: configService.get<number>('port', 3000),
    apiPrefix: configService.get<string>('apiPrefix', 'api/v1'),
    cors: configService.get<AppConfiguration['cors']>('cors'),
  };

  // Security middleware — CSP with explicit connect-src for WebSocket support
  const corsOrigins = config.cors?.origins || ['http://localhost:3001'];
  // Include both wss:// and ws:// for each origin (ws:// needed for non-TLS fallback)
  const wsOrigins = corsOrigins.flatMap((origin: string) => [
    origin.replace(/^https?:\/\//, 'wss://'),
    origin.replace(/^https?:\/\//, 'ws://'),
  ]);
  app.use(
    helmet({
      contentSecurityPolicy: {
        directives: {
          defaultSrc: ["'self'"],
          connectSrc: ["'self'", ...wsOrigins],
          scriptSrc: ["'self'"],
          styleSrc: ["'self'", "'unsafe-inline'", 'https://fonts.googleapis.com'],
          imgSrc: [
            "'self'",
            'data:',
            'blob:',
            // YouTube thumbnails (link node preview)
            'https://img.youtube.com',
            'https://*.ytimg.com',
            // OGP / link-preview thumbnails (external og:image)
            'https:',
          ],
          fontSrc: ["'self'", 'data:', 'https://fonts.gstatic.com'],
          objectSrc: ["'none'"],
          frameAncestors: ["'none'"],
        },
      },
    }),
  );

  // #912: Allow iframing for /embed/* paths — override helmet's frame-ancestors: 'none'
  // Helmet sets X-Frame-Options: DENY + frame-ancestors 'none' globally.
  // This middleware runs after helmet and relaxes both headers for the embed viewer only.
  app.use((req: Request, res: Response, next: NextFunction): void => {
    if (req.path === '/analytics-frame.html') {
      res.removeHeader('X-Frame-Options');
      res.setHeader('Content-Security-Policy', [
        "default-src 'none'",
        "script-src 'self' https://www.googletagmanager.com",
        'connect-src https://*.google-analytics.com https://analytics.google.com',
        'img-src https://*.google-analytics.com',
        "frame-ancestors 'self'",
        "base-uri 'none'",
        "form-action 'none'",
        'sandbox allow-scripts',
      ].join('; '));
      res.setHeader('Referrer-Policy', 'no-referrer');
    } else if (req.path === '/analytics-frame.js') {
      // The analytics frame has an opaque sandbox origin.
      res.setHeader('Cross-Origin-Resource-Policy', 'cross-origin');
    } else if (req.path.startsWith('/embed/')) {
      res.removeHeader('X-Frame-Options');
      const csp = res.getHeader('Content-Security-Policy') as string | undefined;
      if (csp) {
        res.setHeader(
          'Content-Security-Policy',
          csp.replace("frame-ancestors 'none'", 'frame-ancestors *'),
        );
      }
    }
    next();
  });

  // Cookie parser middleware
  app.use(cookieParser());

  // CORS configuration
  app.enableCors({
    origin: config.cors?.origins || ['http://localhost:3001'],
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
    credentials: true,
    allowedHeaders: ['Content-Type', 'Authorization', 'X-Request-ID'],
  });

  // Board content is limited to 5 MiB. Leave room for the JSON save envelope.
  const canvasPrefix = `/${config.apiPrefix.replace(/^\/+|\/+$/g, '').toLowerCase()}/canvas/`;
  const canvasSavePath = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}(?:\/(?:nodes|edges))?\/?$/;
  adapter.useBodyParser('json', false, {
    limit: 6 * 1024 * 1024,
    type: request => {
      if (request.method !== 'PATCH' ||
          request.headers['content-type']?.split(';')[0]?.trim().toLowerCase() !== 'application/json') {
        return false;
      }
      const path = request.url?.split('?')[0]?.toLowerCase() ?? '';
      return path.startsWith(canvasPrefix) && canvasSavePath.test(path.slice(canvasPrefix.length));
    },
  });
  // Keep the default JSON limit and raw body capture for other routes, including signed webhooks.
  app.useBodyParser('json');

  // Global prefix for all routes
  app.setGlobalPrefix(config.apiPrefix);

  // Global validation pipe
  // Note: whitelist + forbidNonWhitelisted removed — Zod DTOs (nestjs-zod)
  // don't use class-validator decorators, so ValidationPipe would strip all
  // properties (whitelist) or reject them (forbidNonWhitelisted).
  // Zod schemas handle input validation and unknown-property rejection.
  app.useGlobalPipes(
    new ValidationPipe({
      transform: true,
      transformOptions: {
        enableImplicitConversion: true,
      },
    }),
  );

  // Global exception filter
  app.useGlobalFilters(new HttpExceptionFilter());

  // Global logging interceptor
  app.useGlobalInterceptors(new LoggingInterceptor());

  // Swagger API documentation (only in development)
  if (config.nodeEnv !== 'production') {
    try {
      const swaggerConfig = new DocumentBuilder()
        .setTitle('D-Sket Canvas API')
        .setDescription('AI-powered canvas collaboration platform API')
        .setVersion('0.1.0')
        // Register both bearer auth names so all controllers resolve their lock icons
        .addBearerAuth({ type: 'http', scheme: 'bearer', bearerFormat: 'JWT' })
        .addBearerAuth(
          { type: 'http', scheme: 'bearer', bearerFormat: 'JWT', description: 'JWT Bearer token' },
          'JWT-auth',
        )
        .addTag('Health', 'Health check and readiness probe endpoints')
        .addTag('Authentication', 'User authentication endpoints')
        .addTag('Workspaces', 'Workspace management endpoints')
        .addTag('Canvas', 'Canvas management endpoints')
        .addTag('Folders', 'Folder management endpoints')
        .addTag('Comments', 'Canvas comment endpoints')
        .addTag('File', 'File upload/download endpoints')
        .addTag('Export', 'Canvas export endpoints')
        .addTag('Import', 'Canvas import endpoints')
        .addTag('Templates', 'Canvas template endpoints')
        .addTag('Teams', 'Team management endpoints')
        .addTag('Sharing', 'Canvas sharing and permission endpoints')
        .addTag('Invitations', 'Workspace invitation endpoints')
        .addTag('Notifications', 'User notification endpoints')
        .addTag('AI', 'AI canvas report generation endpoints')
        .addTag('AI Keys (BYOK)', 'Bring-Your-Own-Key — manage user AI API keys')
        .addTag('Subscriptions', 'Subscription plan management endpoints')
        .addTag('Payments', 'Payment and billing endpoints')
        .addTag('Credits', 'AI credit management endpoints')
        .addTag('CS', 'Customer support webhook (Channel Talk) endpoints')
        .addTag('Metrics', 'Performance and monitoring metrics endpoints')
        .build();

      const rawDocument = SwaggerModule.createDocument(app, swaggerConfig);
      const document = cleanupOpenApiDoc(rawDocument);
      SwaggerModule.setup('docs', app, document, {
        swaggerOptions: {
          persistAuthorization: true,
        },
      });

      logger.log(`Swagger documentation available at http://localhost:${config.port}/docs`);
    } catch (swaggerError) {
      logger.warn(
        `Swagger initialization failed (app will start without /docs): ${swaggerError instanceof Error ? swaggerError.message : swaggerError}`,
      );
    }
  }

  // Enable graceful shutdown — triggers OnModuleDestroy on all providers
  app.enableShutdownHooks();

  // Start the server
  await app.listen(config.port);
  const httpServer = app.getHttpServer();

  logger.log(`Application is running on: http://localhost:${config.port}`);
  logger.log(`Environment: ${config.nodeEnv}`);
  logger.log(`API prefix: ${config.apiPrefix}`);

  // ─── Graceful Shutdown Handler ────────────────────────────────────────────
  // Strategy:
  //   1. SIGTERM received (k8s sends this before SIGKILL)
  //   2. Stop accepting new HTTP connections immediately
  //   3. Wait up to 10s for in-flight requests to complete (drain)
  //   4. NestJS enableShutdownHooks() calls OnModuleDestroy on all providers
  //      (Redis, DB pool, S3 client, etc.)
  //   5. Exit 0 — k8s terminationGracePeriodSeconds:30 acts as safety net
  // ──────────────────────────────────────────────────────────────────────────
  const gracefulShutdown = (signal: string): void => {
    logger.log(`[GracefulShutdown] ${signal} received — stopping new connections`);

    // Close HTTP server (reject new connections, drain existing)
    httpServer.close(async () => {
      logger.log('[GracefulShutdown] HTTP connections drained — NestJS modules closing');
      // NestJS shutdown hooks already called by enableShutdownHooks(); just exit cleanly
      process.exit(0);
    });

    // Safety timeout: if drain takes longer than 10s, force exit
    // k8s terminationGracePeriodSeconds:30 will SIGKILL at 30s anyway
    const drainTimeout = setTimeout(() => {
      logger.error('[GracefulShutdown] 10s drain timeout exceeded — forcing process.exit(1)');
      process.exit(1);
    }, 10_000);

    // Allow the timeout to be garbage-collected if process exits normally first
    drainTimeout.unref();
  };

  // Register once — avoid duplicate handlers on test restarts
  process.once('SIGTERM', () => gracefulShutdown('SIGTERM'));
  process.once('SIGINT', () => gracefulShutdown('SIGINT'));
}

bootstrap().catch(error => {
  console.error('Failed to start application:', error);
  process.exit(1);
});
