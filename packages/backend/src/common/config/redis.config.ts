import { Injectable, Logger, InternalServerErrorException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import Redis from 'ioredis';
import { RedisConfiguration } from './configuration';

@Injectable()
export class RedisConfigService {
  private readonly logger = new Logger(RedisConfigService.name);
  private client: Redis | null = null;

  constructor(private readonly configService: ConfigService) {}

  getClient(): Redis {
    if (this.client) {
      return this.client;
    }

    const redisConfig = this.configService.get<RedisConfiguration>('redis');

    if (!redisConfig) {
      throw new InternalServerErrorException('Redis configuration is not defined');
    }

    this.client = new Redis({
      host: redisConfig.host,
      port: redisConfig.port,
      password: redisConfig.password || undefined,
      db: redisConfig.db,

      // #331: Bounded retry strategy — exponential back-off capped at 2 s,
      // stop retrying after 20 attempts to avoid queue pile-up.
      retryStrategy: (times: number): number | null => {
        if (times > 20) {
          this.logger.error(`Redis: giving up after ${times} reconnect attempts`);
          return null; // stop retrying
        }
        return Math.min(times * 100, 2000);
      },

      // #331: Limit per-request retries to prevent request queue exhaustion
      maxRetriesPerRequest: 3,

      // #331: Connection pool / socket hygiene
      connectTimeout: 10000, // 10 s connection timeout
      commandTimeout: 30000, // 30 s per-command timeout (AI generate streaming/long ops)
      keepAlive: 10000, // TCP keep-alive every 10 s
      enableOfflineQueue: true, // queue commands during reconnect
      maxLoadingRetryTime: 5000, // max time to wait while Redis is loading

      enableReadyCheck: true,
      lazyConnect: false,
    });

    this.client.on('connect', () => {
      this.logger.log('Redis client connected');
    });

    this.client.on('ready', () => {
      this.logger.log('Redis client ready');
    });

    this.client.on('error', (error: Error) => {
      this.logger.error(`Redis client error: ${error.message}`);
    });

    this.client.on('close', () => {
      this.logger.warn('Redis client connection closed');
    });

    return this.client;
  }

  async onModuleDestroy(): Promise<void> {
    if (this.client) {
      await this.client.quit();
      this.client = null;
    }
  }
}
