import { Module, Global } from '@nestjs/common';
import { ThrottlerModule, ThrottlerModuleOptions, ThrottlerStorage } from '@nestjs/throttler';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { JwtModule } from '@nestjs/jwt';
import { RedisThrottlerStorage } from './redis-throttler.storage';
import { CustomThrottlerGuard } from './throttler.guard';

/**
 * ThrottlerCoreModule
 *
 * Configures @nestjs/throttler with Redis storage for multi-pod safety.
 *
 * Named throttlers:
 * - "global"  — 60 req/min (all endpoints)
 * - "auth"    — 10 req/min (POST /auth/*)
 * - "ai"      — 30 req/min (POST /ai/*)
 * - "webhook" — 100 req/min (POST /cs/webhook)
 *
 * Use @Throttle({ auth: { limit: 10, ttl: 60 } }) for per-endpoint overrides.
 * Use @SkipThrottle() to bypass for specific routes (e.g. health).
 */
@Global()
@Module({
  imports: [
    JwtModule.registerAsync({
      imports: [ConfigModule],
      inject: [ConfigService],
      useFactory: (config: ConfigService) => ({
        secret: config.getOrThrow<string>('JWT_SECRET'),
      }),
    }),
    ThrottlerModule.forRootAsync({
      imports: [ConfigModule],
      inject: [ConfigService, RedisThrottlerStorage],
      useFactory: (config: ConfigService, storage: ThrottlerStorage): ThrottlerModuleOptions => ({
        storage,
        throttlers: [
          {
            name: 'global',
            ttl: config.get<number>('THROTTLE_GLOBAL_TTL', 60),
            limit: config.get<number>('THROTTLE_GLOBAL_LIMIT', 60),
          },
          {
            name: 'auth',
            ttl: config.get<number>('THROTTLE_AUTH_TTL', 60),
            limit: config.get<number>('THROTTLE_AUTH_LIMIT', 10),
          },
          {
            name: 'ai',
            ttl: config.get<number>('THROTTLE_AI_TTL', 60),
            limit: config.get<number>('THROTTLE_AI_LIMIT', 30),
          },
          {
            name: 'webhook',
            ttl: config.get<number>('THROTTLE_WEBHOOK_TTL', 60),
            limit: config.get<number>('THROTTLE_WEBHOOK_LIMIT', 100),
          },
        ],
      }),
    }),
  ],
  providers: [RedisThrottlerStorage, CustomThrottlerGuard],
  exports: [ThrottlerModule, RedisThrottlerStorage, CustomThrottlerGuard],
})
export class ThrottlerCoreModule {}
