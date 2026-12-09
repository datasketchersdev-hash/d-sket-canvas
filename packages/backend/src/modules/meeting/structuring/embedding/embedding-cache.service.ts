/**
 * EmbeddingCacheService (#1105)
 *
 * Redis-backed cache for node label embeddings.
 * Avoids re-embedding the same node labels across meeting sessions.
 *
 * Key scheme:
 *   meeting:embedding:node:{sha256(text)} → JSON.stringify(vector)
 *
 * TTL: 7 days (604 800 s) — node labels rarely change; long TTL prevents
 * redundant API calls across multiple sessions using the same canvas.
 *
 * getOrComputeBatch():
 *   1. Check Redis for all texts in parallel (MGET)
 *   2. Batch-embed cache misses via the provider
 *   3. MSET cache results for misses
 *   4. Return results in original order
 */

import { Injectable, Logger } from '@nestjs/common';
import { createHash } from 'crypto';
import { RedisConfigService } from '../../../../common/config/redis.config';
import { EmbeddingProvider } from './embedding-provider.interface';
import { EmbeddingMetricsService } from './embedding-metrics.service';

const KEY_PREFIX = 'meeting:embedding:node:';
const TTL_SECONDS = 7 * 24 * 3600; // 7 days

function sha256(text: string): string {
  return createHash('sha256').update(text, 'utf8').digest('hex');
}

@Injectable()
export class EmbeddingCacheService {
  private readonly logger = new Logger(EmbeddingCacheService.name);

  constructor(
    private readonly redisConfigService: RedisConfigService,
    private readonly embeddingMetrics: EmbeddingMetricsService,
  ) {}

  /** Compute or retrieve cached embedding for a single text. */
  async getOrCompute(text: string, provider: EmbeddingProvider): Promise<number[]> {
    const results = await this.getOrComputeBatch([text], provider);
    return results[0] ?? [];
  }

  /**
   * Compute or retrieve cached embeddings for a batch of texts.
   * Returns results in the same order as the input array.
   */
  async getOrComputeBatch(texts: string[], provider: EmbeddingProvider): Promise<number[][]> {
    if (!texts.length) return [];

    const redis = this.redisConfigService.getClient();
    const keys = texts.map(t => `${KEY_PREFIX}${sha256(t)}`);

    // 1. Batch-check cache (MGET)
    const cached = await redis.mget(...keys);

    // 2. Identify misses
    const missingIndices: number[] = [];
    const missingTexts: string[] = [];
    for (let i = 0; i < cached.length; i++) {
      if (cached[i] === null) {
        const text = texts[i];
        if (text !== undefined) {
          missingIndices.push(i);
          missingTexts.push(text);
        }
      }
    }

    // 3. Record cache hit/miss metrics (fire-and-forget)
    const hitCount = texts.length - missingIndices.length;
    void this.embeddingMetrics.recordCacheResult(hitCount, missingIndices.length);

    // 4. Batch-embed misses
    let freshVectors: number[][] = [];
    if (missingTexts.length > 0) {
      try {
        freshVectors = await provider.embedBatch(missingTexts);
      } catch (err) {
        this.logger.warn(
          `Embedding batch failed (${missingTexts.length} texts): ${err instanceof Error ? err.message : String(err)} — returning empty vectors for misses`,
        );
        freshVectors = missingTexts.map(() => []);
      }
    }

    // 4. Cache fresh results (pipeline MSET + EXPIRE)
    if (freshVectors.length > 0) {
      const pipeline = redis.pipeline();
      for (let j = 0; j < missingIndices.length; j++) {
        const vec = freshVectors[j];
        const key = keys[missingIndices[j] ?? -1];
        if (!vec || !key) continue;
        if (vec.length > 0) {
          pipeline.set(key, JSON.stringify(vec), 'EX', TTL_SECONDS);
        }
      }
      await pipeline.exec();

      this.logger.debug(`Cached ${freshVectors.filter(v => v.length > 0).length} new embeddings`);
    }

    // 5. Merge cached + fresh, return in original order
    const result: number[][] = new Array(texts.length);
    let freshIdx = 0;
    for (let i = 0; i < texts.length; i++) {
      if (cached[i] !== null) {
        try {
          result[i] = JSON.parse(cached[i]!) as number[];
        } catch {
          result[i] = [];
        }
      } else {
        result[i] = freshVectors[freshIdx++] ?? [];
      }
    }

    return result;
  }

  /** Remove a cached embedding (e.g. when a node label changes). */
  async invalidate(text: string): Promise<void> {
    const redis = this.redisConfigService.getClient();
    await redis.del(`${KEY_PREFIX}${sha256(text)}`);
  }
}
