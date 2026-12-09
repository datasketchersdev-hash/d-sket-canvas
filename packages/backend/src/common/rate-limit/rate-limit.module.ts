import { Module, Global, Logger, OnModuleInit } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { RateLimitService } from './rate-limit.service';
import { RateLimitGuard, AIRateLimitGuard, ExportRateLimitGuard } from './rate-limit.guard';

/**
 * Rate Limit Configuration
 */
export interface RateLimitConfig {
  /** Enable rate limiting */
  enabled: boolean;
  /** Redis key prefix for rate limit counters */
  keyPrefix: string;
  /** Default limits by type */
  limits: {
    /** API calls: requests per window */
    api: { points: number; duration: number };
    /** AI generation: requests per window */
    ai: { points: number; duration: number };
    /** Export operations: requests per window */
    export: { points: number; duration: number };
  };
  /** Skip rate limiting for these IP addresses */
  whitelist: string[];
  /** Skip rate limiting for premium users */
  bypassPremium: boolean;
}

/**
 * Default rate limit configuration
 */
export const defaultRateLimitConfig: RateLimitConfig = {
  enabled: true,
  keyPrefix: 'dsket:ratelimit:',
  limits: {
    api: { points: 100, duration: 60 }, // 100 requests per minute
    ai: { points: 10, duration: 60 }, // 10 requests per minute
    export: { points: 20, duration: 60 }, // 20 requests per minute
  },
  whitelist: ['127.0.0.1', '::1'],
  bypassPremium: true,
};

/**
 * Rate Limit Module
 *
 * Provides Redis-based rate limiting with:
 * - Configurable limits per endpoint type
 * - IP-based and user-based limiting
 * - Sliding window algorithm
 * - Premium user bypass
 */
@Global()
@Module({
  imports: [ConfigModule],
  providers: [
    RateLimitService,
    RateLimitGuard,
    AIRateLimitGuard,
    ExportRateLimitGuard,
    {
      provide: 'RATE_LIMIT_CONFIG',
      useFactory: (configService: ConfigService): RateLimitConfig => ({
        enabled: configService.get<boolean>('RATE_LIMIT_ENABLED', true),
        keyPrefix: configService.get<string>('RATE_LIMIT_KEY_PREFIX', 'dsket:ratelimit:'),
        limits: {
          api: {
            points: configService.get<number>('RATE_LIMIT_API_POINTS', 100),
            duration: configService.get<number>('RATE_LIMIT_API_DURATION', 60),
          },
          ai: {
            points: configService.get<number>('RATE_LIMIT_AI_POINTS', 10),
            duration: configService.get<number>('RATE_LIMIT_AI_DURATION', 60),
          },
          export: {
            points: configService.get<number>('RATE_LIMIT_EXPORT_POINTS', 20),
            duration: configService.get<number>('RATE_LIMIT_EXPORT_DURATION', 60),
          },
        },
        whitelist: configService
          .get<string>('RATE_LIMIT_WHITELIST', '127.0.0.1,::1')
          .split(',')
          .map(ip => ip.trim()),
        bypassPremium: configService.get<boolean>('RATE_LIMIT_BYPASS_PREMIUM', true),
      }),
      inject: [ConfigService],
    },
  ],
  exports: [
    RateLimitService,
    RateLimitGuard,
    AIRateLimitGuard,
    ExportRateLimitGuard,
    'RATE_LIMIT_CONFIG',
  ],
})
export class RateLimitModule implements OnModuleInit {
  private readonly logger = new Logger(RateLimitModule.name);

  constructor(private readonly rateLimitService: RateLimitService) {}

  async onModuleInit(): Promise<void> {
    this.logger.log('Rate limit module initialized');
  }
}
