/**
 * MeetingContextWorkingSetService (#1104)
 *
 * Redis Sorted Set that tracks recently touched node IDs per meeting session.
 * Score = Unix timestamp (ms), so ZRANGEBYSCORE can filter by time window.
 *
 * Key: meeting:working-set:{sessionId}
 * TTL: 2 h (same as other meeting keys)
 *
 * Updated by:
 *   - ContextRetrievalPipelineService after each structuring run (additions)
 *   - (Future) Gateway canvas:update / canvas:create handlers
 */

import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { RedisConfigService } from '../../../../common/config/redis.config';
import { KEY_TTL_SECONDS, workingSetKey } from '../redis-keys';

/** Maximum items to retain in the working set (evicts oldest beyond this). */
const MAX_WORKING_SET_SIZE = 50;

@Injectable()
export class MeetingContextWorkingSetService {
  private readonly logger = new Logger(MeetingContextWorkingSetService.name);

  /**
   * Time window (minutes) for getRecent() lookback.
   * Controlled by env MEETING_CONTEXT_WORKING_SET_TTL_MINUTES (default 60).
   * Covers a full 1-hour meeting so long-distance nodes remain in context.
   */
  readonly ttlMinutes: number;

  /** Redis key TTL: at least 2× the working-set window so data outlives it. */
  private readonly keyTtlSeconds: number;

  constructor(
    private readonly redisConfigService: RedisConfigService,
    private readonly configService: ConfigService,
  ) {
    this.ttlMinutes = this.configService.get<number>(
      'MEETING_CONTEXT_WORKING_SET_TTL_MINUTES',
      90, // #1129: QA recommendation — 90min covers typical meeting duration
    );
    this.keyTtlSeconds = Math.max(KEY_TTL_SECONDS, this.ttlMinutes * 60 * 2);
  }

  /**
   * Add node IDs to the working set with the current timestamp as score.
   * Silently no-ops on empty arrays.
   */
  async addActivity(sessionId: string, nodeIds: string[]): Promise<void> {
    if (!nodeIds.length) return;

    const redis = this.redisConfigService.getClient();
    const key = workingSetKey(sessionId);
    const now = Date.now();

    // ZADD: score = timestamp, member = nodeId
    const args = nodeIds.flatMap(id => [now, id]);
    await redis.zadd(key, ...args);

    // Trim to MAX_WORKING_SET_SIZE (keep most recent)
    await redis.zremrangebyrank(key, 0, -(MAX_WORKING_SET_SIZE + 1));

    // Refresh TTL on every write (at least 2× the working-set window)
    await redis.expire(key, this.keyTtlSeconds);

    this.logger.debug(`[${sessionId}] Working set: added ${nodeIds.length} nodes`);
  }

  /**
   * Return the most recent node IDs within the given time window.
   *
   * @param sessionId  Meeting session ID
   * @param minutes    How far back to look (default: this.ttlMinutes from env)
   * @param limit      Maximum results (default 10)
   */
  async getRecent(sessionId: string, minutes = this.ttlMinutes, limit = 10): Promise<string[]> {
    const redis = this.redisConfigService.getClient();
    const key = workingSetKey(sessionId);

    const since = Date.now() - minutes * 60 * 1000;

    // ZRANGEBYSCORE with LIMIT: most-recent first (ZREVRANGEBYSCORE)
    const results = await redis.zrevrangebyscore(key, '+inf', since, 'LIMIT', 0, limit);
    return results;
  }

  /**
   * Clear the working set for a session (call after session ends).
   */
  async clear(sessionId: string): Promise<void> {
    const redis = this.redisConfigService.getClient();
    await redis.del(workingSetKey(sessionId));
  }
}
