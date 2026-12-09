import { Module, Global, OnModuleInit, Logger } from '@nestjs/common';
import { CacheModule as NestCacheModule } from '@nestjs/cache-manager';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { redisStore } from 'cache-manager-ioredis-yet';
import { CacheService } from './cache.service';
import { cacheConfig, cacheTtlConfig, CacheConfigService } from '../config/cache.config';

/**
 * Global Cache Module
 *
 * Provides Redis-based caching with:
 * - Automatic cache key prefixing
 * - Configurable TTL settings
 * - Pattern-based key management
 * - Cache warming capabilities
 */
@Global()
@Module({
  imports: [
    ConfigModule.forFeature(cacheConfig),
    ConfigModule.forFeature(cacheTtlConfig),
    NestCacheModule.registerAsync({
      imports: [ConfigModule],
      inject: [ConfigService],
      useFactory: async (configService: ConfigService) => {
        const logger = new Logger('CacheModule');
        const host = configService.get<string>('cache.host', 'localhost');
        const port = configService.get<number>('cache.port', 6379);
        const password = configService.get<string>('cache.password', '');
        const db = configService.get<number>('cache.db', 1);
        const defaultTtl = configService.get<number>('cache.defaultTtl', 300);
        const keyPrefix = configService.get<string>('cache.keyPrefix', 'dsket:cache:');

        logger.log(`Connecting to Redis at ${host}:${port} (db: ${db})`);

        // Helper function with timeout
        const withTimeout = <T>(promise: Promise<T>, timeoutMs: number): Promise<T> => {
          return Promise.race([
            promise,
            new Promise<T>((_, reject) =>
              setTimeout(() => reject(new Error(`Timeout after ${timeoutMs}ms`)), timeoutMs),
            ),
          ]);
        };

        try {
          const store = await withTimeout(
            redisStore({
              host,
              port,
              password: password || undefined,
              db,
              keyPrefix,
              ttl: defaultTtl * 1000, // Convert to milliseconds
              connectTimeout: 5000,
              maxRetriesPerRequest: 3,
            }),
            10000, // 10 second overall timeout
          );

          logger.log('Redis cache store connected successfully');

          return {
            store,
            ttl: defaultTtl * 1000,
          };
        } catch (error) {
          logger.error(
            `Failed to connect to Redis: ${error instanceof Error ? error.message : error}`,
          );
          logger.warn('Falling back to in-memory cache');
          // Return undefined to use default in-memory cache
          return {
            ttl: defaultTtl * 1000,
          };
        }
      },
    }),
  ],
  providers: [CacheService, CacheConfigService],
  exports: [NestCacheModule, CacheService, CacheConfigService],
})
export class CacheModule implements OnModuleInit {
  private readonly logger = new Logger(CacheModule.name);

  constructor(private readonly cacheService: CacheService) {}

  async onModuleInit(): Promise<void> {
    this.logger.log('Cache module initialized');

    // Warm up cache with commonly accessed data if needed
    try {
      await this.cacheService.warmUp();
      this.logger.log('Cache warm-up completed');
    } catch (error) {
      this.logger.warn(`Cache warm-up failed: ${error instanceof Error ? error.message : error}`);
    }
  }
}
