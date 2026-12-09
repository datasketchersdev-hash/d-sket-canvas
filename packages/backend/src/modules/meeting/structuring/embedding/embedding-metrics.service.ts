/**
 * EmbeddingMetricsService (#1116)
 *
 * Tracks embedding API usage and cache hit/miss via Redis HINCRBY.
 *
 * Key scheme (HASH):
 *   meeting:embedding:metrics:daily:{YYYY-MM-DD}
 *     api_calls       — number of callApi() invocations (batch = 1)
 *     api_texts       — total number of individual texts embedded
 *     total_tokens    — sum of usage.total_tokens from OpenAI responses
 *     cache_hits      — texts served from Redis cache
 *     cache_misses    — texts that required an API call
 *
 * TTL: 30 days (metrics auto-expire to prevent Redis bloat).
 */

import { Injectable, Logger } from '@nestjs/common';
import { RedisConfigService } from '../../../../common/config/redis.config';

const KEY_PREFIX = 'meeting:embedding:metrics:daily:';
const TTL_SECONDS = 30 * 24 * 3600; // 30 days

@Injectable()
export class EmbeddingMetricsService {
  private readonly logger = new Logger(EmbeddingMetricsService.name);

  constructor(private readonly redisConfigService: RedisConfigService) {}

  /**
   * Record a completed embedding API call.
   * @param textCount  — number of texts in this batch
   * @param totalTokens — usage.total_tokens from OpenAI response (0 if unavailable)
   */
  async recordApiCall(textCount: number, totalTokens: number): Promise<void> {
    try {
      const key = `${KEY_PREFIX}${this.today()}`;
      const redis = this.redisConfigService.getClient();
      const pipeline = redis.pipeline();
      pipeline.hincrby(key, 'api_calls', 1);
      pipeline.hincrby(key, 'api_texts', textCount);
      pipeline.hincrby(key, 'total_tokens', totalTokens);
      pipeline.expire(key, TTL_SECONDS);
      await pipeline.exec();
    } catch (err) {
      // Metrics are non-critical — log and continue
      this.logger.warn(
        `Failed to record embedding API call metrics: ${err instanceof Error ? err.message : String(err)}`,
      );
    }
  }

  /**
   * Record cache hit/miss counts for a batch.
   * @param hits   — number of texts found in cache
   * @param misses — number of texts that required API calls
   */
  async recordCacheResult(hits: number, misses: number): Promise<void> {
    if (hits === 0 && misses === 0) return;
    try {
      const key = `${KEY_PREFIX}${this.today()}`;
      const redis = this.redisConfigService.getClient();
      const pipeline = redis.pipeline();
      if (hits > 0) pipeline.hincrby(key, 'cache_hits', hits);
      if (misses > 0) pipeline.hincrby(key, 'cache_misses', misses);
      pipeline.expire(key, TTL_SECONDS);
      await pipeline.exec();
    } catch (err) {
      this.logger.warn(
        `Failed to record embedding cache metrics: ${err instanceof Error ? err.message : String(err)}`,
      );
    }
  }

  /**
   * Retrieve today's metrics snapshot (for health/debug endpoints).
   */
  async getTodayMetrics(): Promise<Record<string, number>> {
    const key = `${KEY_PREFIX}${this.today()}`;
    const redis = this.redisConfigService.getClient();
    const raw = await redis.hgetall(key);
    if (!raw) return {};
    return Object.fromEntries(Object.entries(raw).map(([k, v]) => [k, parseInt(v, 10) || 0]));
  }

  private today(): string {
    return new Date().toISOString().slice(0, 10); // YYYY-MM-DD
  }
}
