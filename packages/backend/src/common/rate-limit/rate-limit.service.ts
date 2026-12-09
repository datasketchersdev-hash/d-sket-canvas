import { Injectable, Inject, Logger, InternalServerErrorException } from '@nestjs/common';
import Redis from 'ioredis';
import { RedisConfigService } from '../config/redis.config';
import { RateLimitConfig, defaultRateLimitConfig } from './rate-limit.module';

/**
 * Rate limit check result
 */
export interface RateLimitResult {
  /** Whether the request is allowed */
  allowed: boolean;
  /** Current number of requests in the window */
  current: number;
  /** Maximum allowed requests in the window */
  limit: number;
  /** Seconds until the rate limit resets */
  resetIn: number;
  /** Remaining requests in the window */
  remaining: number;
}

/**
 * Rate limit options for a specific check
 */
export interface RateLimitOptions {
  /** Key identifier (IP, user ID, etc.) */
  key: string;
  /** Maximum points (requests) allowed */
  points: number;
  /** Duration of the window in seconds */
  duration: number;
  /** Points to consume for this request (default: 1) */
  consume?: number;
}

/**
 * Rate Limit Service
 *
 * Implements sliding window rate limiting using Redis.
 * Uses a combination of sorted sets and TTL for efficient tracking.
 *
 * Algorithm:
 * - Each request is stored with a timestamp score in a sorted set
 * - Old entries (outside the window) are pruned on each check
 * - Count of entries in the window determines if limit is exceeded
 */
@Injectable()
export class RateLimitService {
  private readonly logger = new Logger(RateLimitService.name);
  private readonly redis: Redis;
  private readonly config: RateLimitConfig;

  constructor(
    redisConfigService: RedisConfigService,
    @Inject('RATE_LIMIT_CONFIG') config?: RateLimitConfig,
  ) {
    this.config = config ?? defaultRateLimitConfig;
    this.redis = redisConfigService.getClient();
  }

  /**
   * Check and consume rate limit
   *
   * @param options - Rate limit options
   * @returns Rate limit result
   */
  async consume(options: RateLimitOptions): Promise<RateLimitResult> {
    if (!this.config.enabled) {
      return {
        allowed: true,
        current: 0,
        limit: options.points,
        resetIn: 0,
        remaining: options.points,
      };
    }

    const { key, points, duration, consume = 1 } = options;
    const fullKey = this.config.keyPrefix + key;
    const now = Date.now();
    const windowStart = now - duration * 1000;

    try {
      // Use Redis transaction for atomic operations
      const multi = this.redis.multi();

      // Remove entries outside the window
      multi.zremrangebyscore(fullKey, '-inf', windowStart);

      // Count current entries in the window
      multi.zcount(fullKey, windowStart, '+inf');

      // Add new entry
      multi.zadd(fullKey, now.toString(), `${now}:${Math.random()}`);

      // Set TTL on the key
      multi.expire(fullKey, duration);

      const results = await multi.exec();

      if (!results) {
        throw new InternalServerErrorException('Redis transaction failed');
      }

      const current = (results[1]?.[1] as number | undefined) ?? 0;
      const allowed = current < points;
      const remaining = Math.max(0, points - current - consume);

      // If not allowed, remove the entry we just added
      if (!allowed) {
        await this.redis.zpopmax(fullKey);
      }

      return {
        allowed,
        current: current + (allowed ? consume : 0),
        limit: points,
        resetIn: duration,
        remaining: allowed ? remaining : 0,
      };
    } catch (error) {
      this.logger.error(
        `Rate limit check failed: ${error instanceof Error ? error.message : error}`,
      );
      // Fail open - allow request if rate limiting fails
      return {
        allowed: true,
        current: 0,
        limit: points,
        resetIn: 0,
        remaining: points,
      };
    }
  }

  /**
   * Check rate limit without consuming
   *
   * @param options - Rate limit options
   * @returns Rate limit result
   */
  async check(options: Omit<RateLimitOptions, 'consume'>): Promise<RateLimitResult> {
    if (!this.config.enabled) {
      return {
        allowed: true,
        current: 0,
        limit: options.points,
        resetIn: 0,
        remaining: options.points,
      };
    }

    const { key, points, duration } = options;
    const fullKey = this.config.keyPrefix + key;
    const now = Date.now();
    const windowStart = now - duration * 1000;

    try {
      // Remove old entries and count current
      await this.redis.zremrangebyscore(fullKey, '-inf', windowStart);
      const current = await this.redis.zcount(fullKey, windowStart, '+inf');

      const allowed = current < points;
      const remaining = Math.max(0, points - current);

      return {
        allowed,
        current,
        limit: points,
        resetIn: duration,
        remaining,
      };
    } catch (error) {
      this.logger.error(
        `Rate limit check failed: ${error instanceof Error ? error.message : error}`,
      );
      return {
        allowed: true,
        current: 0,
        limit: options.points,
        resetIn: 0,
        remaining: options.points,
      };
    }
  }

  /**
   * Reset rate limit for a key
   *
   * @param key - Rate limit key
   */
  async reset(key: string): Promise<void> {
    const fullKey = this.config.keyPrefix + key;
    try {
      await this.redis.del(fullKey);
      this.logger.debug(`Rate limit reset for key: ${key}`);
    } catch (error) {
      this.logger.error(
        `Failed to reset rate limit: ${error instanceof Error ? error.message : error}`,
      );
    }
  }

  /**
   * Get rate limit for API calls
   *
   * @param identifier - IP or user ID
   * @returns Rate limit result
   */
  async checkApiLimit(identifier: string): Promise<RateLimitResult> {
    return this.consume({
      key: `api:${identifier}`,
      points: this.config.limits.api.points,
      duration: this.config.limits.api.duration,
    });
  }

  /**
   * Get rate limit for AI generation
   *
   * @param identifier - IP or user ID
   * @returns Rate limit result
   */
  async checkAiLimit(identifier: string): Promise<RateLimitResult> {
    return this.consume({
      key: `ai:${identifier}`,
      points: this.config.limits.ai.points,
      duration: this.config.limits.ai.duration,
    });
  }

  /**
   * Get rate limit for export operations
   *
   * @param identifier - IP or user ID
   * @returns Rate limit result
   */
  async checkExportLimit(identifier: string): Promise<RateLimitResult> {
    return this.consume({
      key: `export:${identifier}`,
      points: this.config.limits.export.points,
      duration: this.config.limits.export.duration,
    });
  }

  /**
   * Check if IP is whitelisted
   *
   * @param ip - IP address
   * @returns true if whitelisted
   */
  isWhitelisted(ip: string): boolean {
    return this.config.whitelist.includes(ip);
  }

  /**
   * Check if premium users should bypass rate limits
   */
  shouldBypassPremium(): boolean {
    return this.config.bypassPremium;
  }

  /**
   * Get configuration
   */
  getConfig(): RateLimitConfig {
    return this.config;
  }
}
