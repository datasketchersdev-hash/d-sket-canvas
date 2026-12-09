import { Injectable, Inject, Logger, OnModuleDestroy, Optional } from '@nestjs/common';
import { CACHE_MANAGER } from '@nestjs/cache-manager';
import { ConfigService } from '@nestjs/config';
import { Cache } from 'cache-manager';
import { CacheTtlConfiguration } from '../config/cache.config';
import { RedisConfigService } from '../config/redis.config';

import { CacheKey } from '../config/cache.config';

/**
 * @deprecated Use CacheKey from config/cache.config.ts instead.
 * Kept as thin aliases for backward compatibility during migration.
 */
export const CacheKeys = {
  canvasList: (userId: string): string => `canvas:list:${userId}`,
  canvasDetail: (canvasId: string): string => CacheKey.canvas.byId(canvasId),
  folderTree: (workspaceId: string): string => CacheKey.folder.tree(workspaceId),
  folderDetail: (folderId: string): string => CacheKey.folder.byId(folderId),
  templateList: (category?: string): string => CacheKey.template.list(category),
  templateDetail: (templateId: string): string => CacheKey.template.byId(templateId),
  userProfile: (userId: string): string => CacheKey.user.byId(userId),
  userPermissions: (userId: string, resourceType: string, resourceId: string): string =>
    `user:permissions:${userId}:${resourceType}:${resourceId}`,
  workspaceMembers: (workspaceId: string): string => CacheKey.workspace.members(workspaceId),
};

/**
 * Cache Invalidation Patterns
 */
export const CachePatterns = {
  allCanvas: (userId: string): string => `canvas:*:${userId}*`,
  allCanvasDetail: (canvasId: string): string => `canvas:detail:${canvasId}*`,
  allFolders: (workspaceId: string): string => `folder:*:${workspaceId}*`,
  allTemplates: (): string => `template:*`,
  allUserData: (userId: string): string => `*:${userId}*`,
};

@Injectable()
export class CacheService implements OnModuleDestroy {
  private readonly logger = new Logger(CacheService.name);
  private readonly keyPrefix: string;
  private warmUpCallbacks: Array<() => Promise<void>> = [];

  constructor(
    @Inject(CACHE_MANAGER) private readonly cacheManager: Cache,
    private readonly configService: ConfigService,
    @Optional() private readonly redisConfigService?: RedisConfigService,
  ) {
    this.keyPrefix = this.configService.get<string>('cache.keyPrefix', 'dsket:cache:');
  }

  /**
   * Get a value from cache
   *
   * @param key - Cache key
   * @returns Cached value or undefined if not found
   */
  async get<T>(key: string): Promise<T | undefined> {
    try {
      const value = await this.cacheManager.get<T>(key);
      if (value !== undefined) {
        this.logger.debug(`Cache hit: ${key}`);
      } else {
        this.logger.debug(`Cache miss: ${key}`);
      }
      return value;
    } catch (error) {
      this.logger.error(
        `Cache get error for key ${key}: ${error instanceof Error ? error.message : error}`,
      );
      return undefined;
    }
  }

  /**
   * Set a value in cache
   *
   * @param key - Cache key
   * @param value - Value to cache
   * @param ttl - Time to live in seconds (optional, uses default if not provided)
   */
  async set<T>(key: string, value: T, ttl?: number): Promise<void> {
    try {
      const ttlMs = ttl ? ttl * 1000 : undefined;
      await this.cacheManager.set(key, value, ttlMs);
      this.logger.debug(`Cache set: ${key} (TTL: ${ttl || 'default'}s)`);
    } catch (error) {
      this.logger.error(
        `Cache set error for key ${key}: ${error instanceof Error ? error.message : error}`,
      );
    }
  }

  /**
   * Delete a value from cache
   *
   * @param key - Cache key to delete
   */
  async del(key: string): Promise<void> {
    try {
      await this.cacheManager.del(key);
      this.logger.debug(`Cache deleted: ${key}`);
    } catch (error) {
      this.logger.error(
        `Cache delete error for key ${key}: ${error instanceof Error ? error.message : error}`,
      );
    }
  }

  /**
   * Delete multiple values matching a pattern
   *
   * @param pattern - Pattern to match keys (supports * wildcard)
   */
  /**
   * #81: Delete keys by pattern using ioredis SCAN + MULTI/EXEC DEL.
   * Previous implementation used cache-manager internal APIs which were fragile.
   *
   * #432: Use MULTI/EXEC instead of plain pipeline to ensure the batch DEL is
   * executed atomically — either all keys are deleted or none are, preventing
   * partial cache invalidation on mid-batch errors.
   */
  async delByPattern(pattern: string): Promise<number> {
    try {
      const redis = this.redisConfigService?.getClient();
      if (!redis) {
        this.logger.warn('delByPattern: RedisConfigService not available, falling back to no-op');
        return 0;
      }

      const fullPattern = `${this.keyPrefix}${pattern}`;
      const keys: string[] = [];

      // SCAN with cursor-based iteration (safe for production, no KEYS command)
      let cursor = '0';
      do {
        const [nextCursor, batch] = await redis.scan(cursor, 'MATCH', fullPattern, 'COUNT', 100);
        cursor = nextCursor;
        keys.push(...batch);
      } while (cursor !== '0');

      if (keys.length === 0) return 0;

      // MULTI/EXEC: atomic batch DEL — all succeed or all fail (#432)
      const multi = redis.multi();
      for (const key of keys) {
        multi.del(key);
      }
      await multi.exec();

      this.logger.debug(
        `Cache pattern delete: ${pattern} (${keys.length} keys via SCAN+MULTI/EXEC)`,
      );
      return keys.length;
    } catch (error) {
      this.logger.error(
        `Cache pattern delete error: ${error instanceof Error ? error.message : error}`,
      );
      return 0;
    }
  }

  /**
   * Clear all cache entries
   */
  async clear(): Promise<void> {
    try {
      // Clear all stores — cache-manager v5 exposes stores on the manager object
      // but doesn't have a typed API for it, so we use a minimal interface
      interface CacheManagerWithStores {
        stores?: Array<{ clear?: () => Promise<void> }>;
      }
      const stores = (this.cacheManager as unknown as CacheManagerWithStores).stores;
      if (stores && stores.length > 0) {
        for (const store of stores) {
          if (store.clear) {
            await store.clear();
          }
        }
      }
      this.logger.log('Cache cleared');
    } catch (error) {
      this.logger.error(`Cache clear error: ${error instanceof Error ? error.message : error}`);
    }
  }

  /**
   * Get or set with callback (cache-aside pattern)
   *
   * @param key - Cache key
   * @param factory - Factory function to generate value if not cached
   * @param ttl - Time to live in seconds
   * @returns Cached or freshly generated value
   */
  async getOrSet<T>(key: string, factory: () => Promise<T>, ttl?: number): Promise<T> {
    const cached = await this.get<T>(key);
    if (cached !== undefined) {
      return cached;
    }

    const value = await factory();
    await this.set(key, value, ttl);
    return value;
  }

  /**
   * Wrap a function with caching
   *
   * @param key - Cache key or key generator
   * @param ttl - Time to live in seconds
   * @returns Decorator function
   */
  wrap<T, Args extends unknown[]>(
    keyGenerator: (...args: Args) => string,
    ttl?: number,
  ): (
    target: Record<string, unknown>,
    _propertyKey: string,
    descriptor: PropertyDescriptor,
  ) => void {
    const getOrSetFn = this.getOrSet.bind(this);
    return function (
      _target: Record<string, unknown>,
      _propertyKey: string,
      descriptor: PropertyDescriptor,
    ) {
      const originalMethod = descriptor.value;
      descriptor.value = async function (...args: Args): Promise<T> {
        const key = keyGenerator(...args);
        return getOrSetFn<T>(key, () => originalMethod.apply(this, args), ttl);
      };
    };
  }

  /**
   * Get TTL configuration for a specific cache type
   *
   * @param type - Cache type (canvasList, canvasDetail, etc.)
   * @returns TTL in seconds
   */
  getTtl(type: keyof CacheTtlConfiguration): number {
    return this.configService.get<number>(`cacheTtl.${type}`, 300);
  }

  /**
   * Register a cache warm-up callback
   *
   * @param callback - Async function to call during warm-up
   */
  registerWarmUpCallback(callback: () => Promise<void>): void {
    this.warmUpCallbacks.push(callback);
  }

  /**
   * Execute cache warm-up
   *
   * Called on module initialization to pre-populate cache.
   */
  async warmUp(): Promise<void> {
    this.logger.log(`Executing ${this.warmUpCallbacks.length} warm-up callbacks`);

    for (const callback of this.warmUpCallbacks) {
      try {
        await callback();
      } catch (error) {
        this.logger.warn(
          `Warm-up callback failed: ${error instanceof Error ? error.message : error}`,
        );
      }
    }
  }

  /**
   * Invalidate canvas-related cache entries
   *
   * @param canvasId - Canvas ID
   * @param userId - User ID (optional)
   */
  async invalidateCanvas(canvasId: string, userId?: string): Promise<void> {
    const keys = [CacheKeys.canvasDetail(canvasId)];
    if (userId) keys.push(CacheKeys.canvasList(userId));
    await Promise.all(keys.map(key => this.del(key)));
  }

  /**
   * Invalidate folder-related cache entries
   *
   * @param workspaceId - Workspace ID
   * @param folderId - Folder ID (optional)
   */
  async invalidateFolder(workspaceId: string, folderId?: string): Promise<void> {
    await this.del(CacheKeys.folderTree(workspaceId));

    if (folderId) {
      await this.del(CacheKeys.folderDetail(folderId));
    }
  }

  /**
   * Invalidate template-related cache entries
   *
   * @param templateId - Template ID (optional)
   * @param category - Category (optional)
   */
  async invalidateTemplate(templateId?: string, category?: string): Promise<void> {
    if (templateId) {
      await this.del(CacheKeys.templateDetail(templateId));
    }

    if (category) {
      await this.del(CacheKeys.templateList(category));
    }

    // Always invalidate the "all" list
    await this.del(CacheKeys.templateList());
  }

  /**
   * Cleanup on module destroy
   */
  async onModuleDestroy(): Promise<void> {
    this.logger.log('Cache service shutting down');
  }
}
