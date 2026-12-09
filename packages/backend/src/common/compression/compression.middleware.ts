import { Injectable, NestMiddleware, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Request, Response, NextFunction } from 'express';
import * as compression from 'compression';
import { isSSERequest } from '../sse/sse-request.util';

/**
 * Compression Configuration
 */
export interface CompressionConfig {
  /** Enable compression (default: true) */
  enabled: boolean;
  /** Minimum response size to compress in bytes (default: 1024 = 1KB) */
  threshold: number;
  /** Compression level (1-9, higher = more compression but slower, default: 6) */
  level: number;
  /** Memory level (1-9, higher = more memory but faster, default: 8) */
  memLevel: number;
  /** Content types to compress */
  filter: (req: Request, res: Response) => boolean;
}

/**
 * Content types that should be compressed
 */
const COMPRESSIBLE_CONTENT_TYPES = [
  'text/html',
  'text/css',
  'text/plain',
  'text/xml',
  'text/javascript',
  'application/javascript',
  'application/json',
  'application/xml',
  'application/rss+xml',
  'application/atom+xml',
  'image/svg+xml',
];

/**
 * Content types that should NOT be compressed (already compressed)
 */
const NON_COMPRESSIBLE_CONTENT_TYPES = [
  'image/jpeg',
  'image/png',
  'image/gif',
  'image/webp',
  'video/',
  'audio/',
  'application/zip',
  'application/gzip',
  'application/x-gzip',
  'application/x-rar-compressed',
  'application/octet-stream',
];

/**
 * Check if content type should be compressed
 *
 * @param contentType - Content-Type header value
 * @returns true if content should be compressed
 */
function shouldCompress(contentType: string | undefined): boolean {
  if (!contentType) {
    return false;
  }

  const lowerContentType = contentType.toLowerCase();

  // Check if explicitly non-compressible
  for (const type of NON_COMPRESSIBLE_CONTENT_TYPES) {
    if (lowerContentType.includes(type)) {
      return false;
    }
  }

  // Check if explicitly compressible
  for (const type of COMPRESSIBLE_CONTENT_TYPES) {
    if (lowerContentType.includes(type)) {
      return true;
    }
  }

  // Default to compressing text-based responses
  return lowerContentType.includes('text/') || lowerContentType.includes('application/json');
}

/**
 * Compression Middleware
 *
 * Applies gzip/deflate compression to responses that:
 * - Are larger than the configured threshold (default: 1KB)
 * - Have a compressible content type
 * - Are not already compressed
 *
 * Supports both gzip and deflate based on Accept-Encoding header.
 * Brotli compression would require the 'iltorb' package.
 */
@Injectable()
export class CompressionMiddleware implements NestMiddleware {
  private readonly logger = new Logger(CompressionMiddleware.name);
  private readonly compressionHandler: ReturnType<typeof compression>;
  private readonly enabled: boolean;

  constructor(private readonly configService: ConfigService) {
    this.enabled = this.configService.get<boolean>('COMPRESSION_ENABLED', true);

    const threshold = this.configService.get<number>('COMPRESSION_THRESHOLD', 1024);
    const level = this.configService.get<number>('COMPRESSION_LEVEL', 6);
    const memLevel = this.configService.get<number>('COMPRESSION_MEM_LEVEL', 8);

    this.compressionHandler = compression({
      threshold,
      level,
      memLevel,
      filter: (req: Request, res: Response): boolean => {
        // Check if response has a content type that should be compressed
        const contentType = res.getHeader('Content-Type') as string | undefined;

        if (!shouldCompress(contentType)) {
          return false;
        }

        // Don't compress if client doesn't accept compression
        const acceptEncoding = req.headers['accept-encoding'];
        if (
          !acceptEncoding ||
          (!acceptEncoding.includes('gzip') && !acceptEncoding.includes('deflate'))
        ) {
          return false;
        }

        // Don't compress if response already has Content-Encoding
        if (res.getHeader('Content-Encoding')) {
          return false;
        }

        // Let compression library handle the default filter
        return compression.filter(req, res);
      },
    });

    this.logger.log(
      `Compression middleware initialized (enabled: ${this.enabled}, threshold: ${threshold}B, level: ${level})`,
    );
  }

  use(req: Request, res: Response, next: NextFunction): void {
    if (!this.enabled) {
      return next();
    }

    // Skip compression for server-sent events
    if (isSSERequest(req)) {
      return next();
    }

    // Skip compression for WebSocket upgrade requests
    if (req.headers.upgrade === 'websocket') {
      return next();
    }

    this.compressionHandler(req, res, next);
  }
}

/**
 * Create compression middleware function for use with app.use()
 *
 * @param options - Compression options
 * @returns Express middleware
 */
export function createCompressionMiddleware(
  options?: Partial<CompressionConfig>,
): ReturnType<typeof compression> {
  const threshold = options?.threshold ?? 1024;
  const level = options?.level ?? 6;
  const memLevel = options?.memLevel ?? 8;

  return compression({
    threshold,
    level,
    memLevel,
    filter:
      options?.filter ??
      ((req: Request, res: Response): boolean => {
        const contentType = res.getHeader('Content-Type') as string | undefined;
        if (!shouldCompress(contentType)) {
          return false;
        }
        return compression.filter(req, res);
      }),
  });
}
