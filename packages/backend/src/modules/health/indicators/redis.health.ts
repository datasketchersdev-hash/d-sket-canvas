import { Injectable, Logger, ServiceUnavailableException } from '@nestjs/common';
import { HealthIndicator, HealthIndicatorResult, HealthCheckError } from '@nestjs/terminus';
import { RedisConfigService } from '@/common/config/redis.config';

@Injectable()
export class RedisHealthIndicator extends HealthIndicator {
  private readonly logger = new Logger(RedisHealthIndicator.name);

  constructor(private readonly redisConfigService: RedisConfigService) {
    super();
  }

  async isHealthy(key: string): Promise<HealthIndicatorResult> {
    try {
      const client = this.redisConfigService.getClient();
      const startTime = Date.now();

      // Perform a PING command to check Redis connectivity
      const result = await client.ping();
      const responseTime = Date.now() - startTime;

      if (result !== 'PONG') {
        throw new ServiceUnavailableException(`Unexpected Redis PING response: ${result}`);
      }

      // Get Redis info for additional metrics
      const info = await client.info('server');
      const versionMatch = info.match(/redis_version:(\S+)/);
      const version = versionMatch ? versionMatch[1] : 'unknown';

      return this.getStatus(key, true, {
        responseTime: `${responseTime}ms`,
        version,
      });
    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : 'Unknown error';
      this.logger.error(`Redis health check failed: ${errorMessage}`);

      throw new HealthCheckError(
        'Redis health check failed',
        this.getStatus(key, false, {
          error: errorMessage,
        }),
      );
    }
  }
}
