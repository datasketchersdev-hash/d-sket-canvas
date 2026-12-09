import { Injectable, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { ThrottlerStorage } from '@nestjs/throttler';
import { ConfigService } from '@nestjs/config';
import Redis from 'ioredis';

/** @nestjs/throttler v5 storage record (not publicly re-exported) */
interface ThrottlerStorageRecord {
  totalHits: number;
  timeToExpire: number;
}

/**
 * Redis-backed ThrottlerStorage (multi-pod safe)
 *
 * Uses Redis INCR + PEXPIRE so all pods share the same counter.
 * Falls back gracefully (fail-open) if Redis is unavailable.
 *
 * Key format: throttler:{key}
 * Separate Redis DB (REDIS_THROTTLER_DB, default 1) to avoid
 * collisions with the main cache DB.
 *
 * API: ThrottlerStorage v5 — increment(key: string, ttl: number)
 */
@Injectable()
export class RedisThrottlerStorage implements ThrottlerStorage, OnModuleInit, OnModuleDestroy {
  private client!: Redis;

  constructor(private readonly configService: ConfigService) {}

  onModuleInit(): void {
    this.client = new Redis({
      ...this.getRedisOptions(),
      lazyConnect: true,
      enableOfflineQueue: false,
      maxRetriesPerRequest: 1,
    });

    this.client.on('error', () => {
      // Silent — fail-open handled per-request
    });

    this.client.connect().catch(() => {
      // Connect failure handled silently
    });
  }

  async onModuleDestroy(): Promise<void> {
    await this.client?.quit().catch(() => {});
  }

  /**
   * #764: Lua script makes INCR + conditional PEXPIRE fully atomic.
   * Without Lua, two pods could both see totalHits===1 and both call PEXPIRE,
   * or (worse) PEXPIRE could be skipped if the connection drops between calls.
   *
   * Returns: [totalHits, pttlAfter]
   *   - If key is new (or TTL missing), sets TTL to ARGV[1] ms and returns that.
   *   - Otherwise returns current PTTL so callers can compute timeToExpire.
   */
  private static readonly INCR_EXPIRE_LUA = `
    local hits = redis.call('INCR', KEYS[1])
    local pttl = redis.call('PTTL', KEYS[1])
    if hits == 1 or pttl < 0 then
      redis.call('PEXPIRE', KEYS[1], ARGV[1])
      pttl = tonumber(ARGV[1])
    end
    return {hits, pttl}
  `;

  /**
   * Atomically increment request counter.
   * ttl is in seconds (ThrottlerOptions.ttl).
   */
  async increment(key: string, ttl: number): Promise<ThrottlerStorageRecord> {
    const redisKey = `throttler:${key}`;
    const ttlMs = ttl * 1000;

    try {
      const result = (await this.client.eval(
        RedisThrottlerStorage.INCR_EXPIRE_LUA,
        1, // numkeys
        redisKey, // KEYS[1]
        String(ttlMs), // ARGV[1]
      )) as [number, number];

      const totalHits = result[0];
      const currentPttl = result[1];
      const timeToExpire = currentPttl > 0 ? Math.ceil(currentPttl / 1000) : ttl;

      return { totalHits, timeToExpire };
    } catch {
      // Redis unavailable — fail open (no throttling)
      return { totalHits: 1, timeToExpire: ttl };
    }
  }

  private getRedisOptions(): { host: string; port: number; password?: string; db: number } {
    const password =
      this.configService.get<string>('redis.password') ||
      this.configService.get<string>('REDIS_PASSWORD') ||
      undefined;

    return {
      host:
        this.configService.get<string>('redis.host') ||
        this.configService.get<string>('REDIS_HOST', 'localhost'),
      port:
        this.configService.get<number>('redis.port') ||
        this.configService.get<number>('REDIS_PORT', 6379),
      ...(password ? { password } : {}),
      db:
        this.configService.get<number>('REDIS_THROTTLER_DB') ||
        this.configService.get<number>('redis.db') ||
        1,
    };
  }
}
