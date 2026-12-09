import { Injectable, Logger, OnModuleInit, OnModuleDestroy } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { registerAs } from '@nestjs/config';
import Redis from 'ioredis';
import { parseRedisUrl } from './redis-url.util';

/**
 * Base Cache Configuration Interface
 */
export interface CacheConfiguration {
  /** Redis host */
  host: string;
  /** Redis port */
  port: number;
  /** Redis password */
  password: string;
  /** Redis database number for cache */
  db: number;
  /** Default TTL in seconds */
  defaultTtl: number;
  /** Key prefix for cache entries */
  keyPrefix: string;
  /** Enable cache compression */
  enableCompression: boolean;
  /** Maximum cache size in MB (0 = unlimited) */
  maxSize: number;
}

export interface CacheTtlConfiguration {
  /** Canvas list cache TTL (5 minutes) */
  canvasList: number;
  /** Canvas detail cache TTL (5 minutes) */
  canvasDetail: number;
  /** Template list cache TTL (1 hour) */
  templateList: number;
  /** Folder tree cache TTL (5 minutes) */
  folderTree: number;
  /** User profile cache TTL (15 minutes) */
  userProfile: number;
  /** Permission cache TTL (10 minutes) */
  permissions: number;
}

/**
 * NestJS config factory for cache configuration
 */
export const cacheConfig = registerAs(
  'cache',
  (): CacheConfiguration => {
    const redisUrl = parseRedisUrl(process.env.REDIS_URL);

    return {
      host: process.env.REDIS_CACHE_HOST || process.env.REDIS_HOST || redisUrl.host || 'localhost',
      port: parseInt(
        process.env.REDIS_CACHE_PORT || process.env.REDIS_PORT || String(redisUrl.port || 6379),
        10,
      ),
      password:
        process.env.REDIS_CACHE_PASSWORD || process.env.REDIS_PASSWORD || redisUrl.password || '',
      db: parseInt(process.env.REDIS_CACHE_DB || String(redisUrl.db || 1), 10),
      defaultTtl: parseInt(process.env.CACHE_DEFAULT_TTL || '300', 10),
      keyPrefix: process.env.CACHE_KEY_PREFIX || 'dsket:cache:',
      enableCompression: process.env.CACHE_COMPRESSION === 'true',
      maxSize: parseInt(process.env.CACHE_MAX_SIZE || '0', 10),
    };
  },
);

export const cacheTtlConfig = registerAs(
  'cacheTtl',
  (): CacheTtlConfiguration => ({
    canvasList: parseInt(process.env.CACHE_TTL_CANVAS_LIST || '300', 10),
    canvasDetail: parseInt(process.env.CACHE_TTL_CANVAS_DETAIL || '300', 10),
    templateList: parseInt(process.env.CACHE_TTL_TEMPLATE_LIST || '3600', 10),
    folderTree: parseInt(process.env.CACHE_TTL_FOLDER_TREE || '300', 10),
    userProfile: parseInt(process.env.CACHE_TTL_USER_PROFILE || '900', 10),
    permissions: parseInt(process.env.CACHE_TTL_PERMISSIONS || '600', 10),
  }),
);

/**
 * Cache key namespace definitions
 */
export const CACHE_NAMESPACES = {
  /** Canvas data cache */
  CANVAS: 'canvas',
  /** Canvas node/edge data */
  CANVAS_DATA: 'canvas:data',
  /** Canvas statistics */
  CANVAS_STATS: 'canvas:stats',

  /** User data cache */
  USER: 'user',
  /** User sessions */
  USER_SESSION: 'user:session',
  /** User preferences */
  USER_PREFS: 'user:prefs',

  /** Workspace data cache */
  WORKSPACE: 'workspace',
  /** Workspace statistics */
  WORKSPACE_STATS: 'workspace:stats',

  /** Folder data cache */
  FOLDER: 'folder',
  /** Folder tree cache */
  FOLDER_TREE: 'folder:tree',

  /** Permission cache */
  PERMISSION: 'permission',
  /** Canvas permissions */
  PERMISSION_CANVAS: 'permission:canvas',
  /** Team permissions */
  PERMISSION_TEAM: 'permission:team',

  /** Template cache */
  TEMPLATE: 'template',
  /** Template list */
  TEMPLATE_LIST: 'template:list',

  /** Real-time collaboration */
  REALTIME: 'realtime',
  /** Active sessions per canvas */
  REALTIME_SESSIONS: 'realtime:sessions',
  /** Cursor positions */
  REALTIME_CURSORS: 'realtime:cursors',
  /** Selections */
  REALTIME_SELECTIONS: 'realtime:selections',

  /** Operation sync */
  OPERATION: 'operation',
  /** Pending operations */
  OPERATION_PENDING: 'operation:pending',

  /** Rate limiting */
  RATE_LIMIT: 'ratelimit',

  /** Feature flags */
  FEATURE: 'feature',

  /** API response cache */
  API: 'api',
} as const;

/**
 * TTL configuration per entity type (in seconds)
 */
export const CACHE_TTL = {
  // Canvas data - frequently accessed, moderate change frequency
  [CACHE_NAMESPACES.CANVAS]: 300, // 5 minutes
  [CACHE_NAMESPACES.CANVAS_DATA]: 300, // 5 minutes
  [CACHE_NAMESPACES.CANVAS_STATS]: 600, // 10 minutes

  // User data - frequently accessed, low change frequency
  [CACHE_NAMESPACES.USER]: 1800, // 30 minutes
  [CACHE_NAMESPACES.USER_SESSION]: 3600, // 1 hour
  [CACHE_NAMESPACES.USER_PREFS]: 7200, // 2 hours

  // Workspace data - moderate access, low change frequency
  [CACHE_NAMESPACES.WORKSPACE]: 900, // 15 minutes
  [CACHE_NAMESPACES.WORKSPACE_STATS]: 3600, // 1 hour

  // Folder data - frequently accessed for navigation
  [CACHE_NAMESPACES.FOLDER]: 600, // 10 minutes
  [CACHE_NAMESPACES.FOLDER_TREE]: 900, // 15 minutes

  // Permission data - security critical, short TTL
  [CACHE_NAMESPACES.PERMISSION]: 300, // 5 minutes
  [CACHE_NAMESPACES.PERMISSION_CANVAS]: 300, // 5 minutes
  [CACHE_NAMESPACES.PERMISSION_TEAM]: 600, // 10 minutes

  // Template data - rarely changes
  [CACHE_NAMESPACES.TEMPLATE]: 86400, // 24 hours
  [CACHE_NAMESPACES.TEMPLATE_LIST]: 43200, // 12 hours

  // Real-time data - very short TTL
  [CACHE_NAMESPACES.REALTIME]: 60, // 1 minute
  [CACHE_NAMESPACES.REALTIME_SESSIONS]: 30, // 30 seconds
  [CACHE_NAMESPACES.REALTIME_CURSORS]: 5, // 5 seconds
  [CACHE_NAMESPACES.REALTIME_SELECTIONS]: 30, // 30 seconds

  // Operations - short TTL for sync
  [CACHE_NAMESPACES.OPERATION]: 300, // 5 minutes
  [CACHE_NAMESPACES.OPERATION_PENDING]: 3600, // 1 hour

  // Rate limiting - per configuration
  [CACHE_NAMESPACES.RATE_LIMIT]: 60, // 1 minute

  // Feature flags - moderate TTL
  [CACHE_NAMESPACES.FEATURE]: 300, // 5 minutes

  // API cache - varies by endpoint
  [CACHE_NAMESPACES.API]: 60, // 1 minute default
} as const;

/**
 * Cache key builder utilities
 */
export const CacheKey = {
  /**
   * Build a cache key with namespace and identifiers
   */
  build(namespace: string, ...parts: (string | number)[]): string {
    return [namespace, ...parts].join(':');
  },

  /**
   * Build canvas-related cache keys
   */
  canvas: {
    byId: (id: string): string => CacheKey.build(CACHE_NAMESPACES.CANVAS, id),
    data: (id: string): string => CacheKey.build(CACHE_NAMESPACES.CANVAS_DATA, id),
    stats: (id: string): string => CacheKey.build(CACHE_NAMESPACES.CANVAS_STATS, id),
    list: (folderId: string, page: number): string =>
      CacheKey.build(CACHE_NAMESPACES.CANVAS, 'list', folderId, String(page)),
    search: (query: string, page: number): string =>
      CacheKey.build(CACHE_NAMESPACES.CANVAS, 'search', query, String(page)),
  },

  /**
   * Build user-related cache keys
   */
  user: {
    byId: (id: string): string => CacheKey.build(CACHE_NAMESPACES.USER, id),
    session: (sessionId: string): string =>
      CacheKey.build(CACHE_NAMESPACES.USER_SESSION, sessionId),
    prefs: (userId: string): string => CacheKey.build(CACHE_NAMESPACES.USER_PREFS, userId),
    workspaces: (userId: string): string =>
      CacheKey.build(CACHE_NAMESPACES.USER, userId, 'workspaces'),
  },

  /**
   * Build workspace-related cache keys
   */
  workspace: {
    byId: (id: string): string => CacheKey.build(CACHE_NAMESPACES.WORKSPACE, id),
    stats: (id: string): string => CacheKey.build(CACHE_NAMESPACES.WORKSPACE_STATS, id),
    members: (id: string): string => CacheKey.build(CACHE_NAMESPACES.WORKSPACE, id, 'members'),
  },

  /**
   * Build folder-related cache keys
   */
  folder: {
    byId: (id: string): string => CacheKey.build(CACHE_NAMESPACES.FOLDER, id),
    tree: (workspaceId: string): string =>
      CacheKey.build(CACHE_NAMESPACES.FOLDER_TREE, workspaceId),
    children: (folderId: string): string =>
      CacheKey.build(CACHE_NAMESPACES.FOLDER, folderId, 'children'),
  },

  /**
   * Build permission-related cache keys
   */
  permission: {
    canvas: (canvasId: string, userId: string): string =>
      CacheKey.build(CACHE_NAMESPACES.PERMISSION_CANVAS, canvasId, userId),
    team: (teamId: string, userId: string): string =>
      CacheKey.build(CACHE_NAMESPACES.PERMISSION_TEAM, teamId, userId),
    user: (userId: string): string => CacheKey.build(CACHE_NAMESPACES.PERMISSION, 'user', userId),
  },

  /**
   * Build template-related cache keys
   */
  template: {
    byId: (id: string): string => CacheKey.build(CACHE_NAMESPACES.TEMPLATE, id),
    list: (category?: string): string =>
      CacheKey.build(CACHE_NAMESPACES.TEMPLATE_LIST, category || 'all'),
  },

  /**
   * Build real-time collaboration cache keys
   */
  realtime: {
    sessions: (canvasId: string): string =>
      CacheKey.build(CACHE_NAMESPACES.REALTIME_SESSIONS, canvasId),
    cursors: (canvasId: string): string =>
      CacheKey.build(CACHE_NAMESPACES.REALTIME_CURSORS, canvasId),
    selections: (canvasId: string): string =>
      CacheKey.build(CACHE_NAMESPACES.REALTIME_SELECTIONS, canvasId),
    userSession: (socketId: string): string =>
      CacheKey.build(CACHE_NAMESPACES.REALTIME, 'socket', socketId),
  },

  /**
   * Build operation-related cache keys
   */
  operation: {
    pending: (userId: string, canvasId: string): string =>
      CacheKey.build(CACHE_NAMESPACES.OPERATION_PENDING, userId, canvasId),
    lock: (canvasId: string): string =>
      CacheKey.build(CACHE_NAMESPACES.OPERATION, 'lock', canvasId),
  },

  /**
   * Build rate limit cache keys
   */
  rateLimit: {
    user: (userId: string, endpoint: string): string =>
      CacheKey.build(CACHE_NAMESPACES.RATE_LIMIT, userId, endpoint),
    ip: (ip: string, endpoint: string): string =>
      CacheKey.build(CACHE_NAMESPACES.RATE_LIMIT, 'ip', ip, endpoint),
  },
};

/**
 * Cache warming strategy configuration
 */
export interface CacheWarmingStrategy {
  /** Namespace to warm */
  namespace: string;
  /** Priority (lower = higher priority) */
  priority: number;
  /** Whether to warm on startup */
  warmOnStartup: boolean;
  /** Warm interval in seconds (0 = never) */
  warmIntervalSeconds: number;
  /** Maximum items to warm */
  maxItems: number;
  /** Warm function */
  warmFunction: () => Promise<void>;
}

/**
 * Cache configuration service
 *
 * Provides centralized cache configuration and utilities for:
 * - Cache key patterns and namespaces
 * - TTL settings per entity type
 * - Cache warming strategies
 * - Cache invalidation patterns
 */
@Injectable()
export class CacheConfigService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(CacheConfigService.name);
  private warmingStrategies: CacheWarmingStrategy[] = [];
  private warmingIntervals: Map<string, NodeJS.Timeout> = new Map();
  private redis: Redis | null = null;

  constructor(private readonly configService: ConfigService) {}

  async onModuleInit(): Promise<void> {
    this.initializeRedis();
    // Execute startup warming
    await this.warmStartupCaches();
    // Start warming intervals
    this.startWarmingIntervals();
  }

  async onModuleDestroy(): Promise<void> {
    this.stopWarmingIntervals();
    if (this.redis) {
      await this.redis.quit();
    }
  }

  /**
   * Initialize Redis connection
   */
  private initializeRedis(): void {
    const config = this.configService.get<CacheConfiguration>('cache');
    if (!config) {
      this.logger.warn('Cache configuration not found, using defaults');
      return;
    }

    try {
      this.redis = new Redis({
        host: config.host,
        port: config.port,
        password: config.password || undefined,
        db: config.db,
        keyPrefix: config.keyPrefix,
        retryStrategy: (times: number): number | null => {
          if (times > 3) {
            this.logger.warn('Redis max retries reached, giving up');
            return null; // Stop retrying
          }
          return Math.min(times * 50, 2000);
        },
        maxRetriesPerRequest: 3,
        connectTimeout: 5000,
        lazyConnect: true,
      });

      this.redis.on('error', error => {
        this.logger.error(`Redis cache error: ${error.message}`);
      });

      this.redis.on('connect', () => {
        this.logger.log('Redis cache connected');
      });

      // Connect asynchronously without blocking
      this.redis.connect().catch(error => {
        this.logger.warn(`Failed to connect to Redis: ${error.message}`);
      });
    } catch (error) {
      this.logger.error(
        `Failed to initialize Redis: ${error instanceof Error ? error.message : error}`,
      );
      this.redis = null;
    }
  }

  /**
   * Get Redis client
   */
  getClient(): Redis | null {
    return this.redis;
  }

  /**
   * Get TTL for a specific namespace
   */
  getTTL(namespace: string): number {
    return CACHE_TTL[namespace as keyof typeof CACHE_TTL] || CACHE_TTL[CACHE_NAMESPACES.API];
  }

  /**
   * Get all namespaces
   */
  getNamespaces(): typeof CACHE_NAMESPACES {
    return CACHE_NAMESPACES;
  }

  /**
   * Register a cache warming strategy
   */
  registerWarmingStrategy(strategy: CacheWarmingStrategy): void {
    this.warmingStrategies.push(strategy);
    this.warmingStrategies.sort((a, b) => a.priority - b.priority);

    if (strategy.warmIntervalSeconds > 0) {
      const interval = setInterval(
        () => this.executeWarmingStrategy(strategy),
        strategy.warmIntervalSeconds * 1000,
      );
      this.warmingIntervals.set(strategy.namespace, interval);
    }
  }

  /**
   * Warm caches that are configured for startup
   */
  private async warmStartupCaches(): Promise<void> {
    const startupStrategies = this.warmingStrategies.filter(s => s.warmOnStartup);

    if (startupStrategies.length === 0) {
      return;
    }

    this.logger.log(`Warming ${startupStrategies.length} caches on startup...`);

    for (const strategy of startupStrategies) {
      await this.executeWarmingStrategy(strategy);
    }

    this.logger.log('Startup cache warming complete');
  }

  /**
   * Start cache warming intervals
   */
  private startWarmingIntervals(): void {
    if (this.warmingIntervals.size > 0) {
      this.logger.log(`Started ${this.warmingIntervals.size} cache warming intervals`);
    }
  }

  /**
   * Execute a single warming strategy
   */
  private async executeWarmingStrategy(strategy: CacheWarmingStrategy): Promise<void> {
    try {
      this.logger.debug(`Warming cache: ${strategy.namespace}`);
      const startTime = Date.now();

      await strategy.warmFunction();

      const duration = Date.now() - startTime;
      this.logger.debug(`Cache warming complete: ${strategy.namespace} (${duration}ms)`);
    } catch (error) {
      this.logger.error(`Cache warming failed: ${strategy.namespace} - ${error}`);
    }
  }

  /**
   * Invalidate cache by pattern.
   * #757: Uses SCAN instead of KEYS to avoid blocking Redis on large keyspaces.
   */
  async invalidateByPattern(pattern: string): Promise<number> {
    if (!this.redis) return 0;

    const keys: string[] = [];
    let cursor = '0';
    do {
      const [nextCursor, batch] = await this.redis.scan(cursor, 'MATCH', pattern, 'COUNT', 100);
      keys.push(...batch);
      cursor = nextCursor;
    } while (cursor !== '0');

    if (keys.length === 0) {
      return 0;
    }

    // Remove prefix from keys for deletion
    const keysWithoutPrefix = keys.map(k => k.replace(/^dsket:cache:/, ''));
    await this.redis.del(...keysWithoutPrefix);
    this.logger.debug(`Invalidated ${keys.length} keys matching: ${pattern}`);

    return keys.length;
  }

  /**
   * Invalidate all caches in a namespace
   */
  async invalidateNamespace(namespace: string): Promise<number> {
    return this.invalidateByPattern(`${namespace}:*`);
  }

  /**
   * Get cache statistics
   */
  async getCacheStats(): Promise<{
    keys: number;
    memory: string;
    hitRate: number;
    namespaceStats: Record<string, number>;
  }> {
    if (!this.redis) {
      return {
        keys: 0,
        memory: '0B',
        hitRate: 0,
        namespaceStats: {},
      };
    }

    const info = await this.redis.info('memory');
    const keyspace = await this.redis.info('keyspace');
    const stats = await this.redis.info('stats');

    // Parse memory usage
    const memoryMatch = info.match(/used_memory_human:(\S+)/);
    const memory = memoryMatch?.[1] ?? 'unknown';

    // Parse key count
    const keysMatch = keyspace.match(/keys=(\d+)/);
    const keys = keysMatch?.[1] ? parseInt(keysMatch[1], 10) : 0;

    // Parse hit rate
    const hitsMatch = stats.match(/keyspace_hits:(\d+)/);
    const missesMatch = stats.match(/keyspace_misses:(\d+)/);
    const hits = hitsMatch?.[1] ? parseInt(hitsMatch[1], 10) : 0;
    const misses = missesMatch?.[1] ? parseInt(missesMatch[1], 10) : 0;
    const hitRate = hits + misses > 0 ? (hits / (hits + misses)) * 100 : 0;

    // Count keys per namespace — #757: use SCAN instead of KEYS
    const namespaceStats: Record<string, number> = {};
    for (const namespace of Object.values(CACHE_NAMESPACES)) {
      let nsCursor = '0';
      let nsCount = 0;
      do {
        const [nextCursor, batch] = await this.redis.scan(
          nsCursor,
          'MATCH',
          `${namespace}:*`,
          'COUNT',
          100,
        );
        nsCount += batch.length;
        nsCursor = nextCursor;
      } while (nsCursor !== '0');
      namespaceStats[namespace] = nsCount;
    }

    return {
      keys,
      memory,
      hitRate: Math.round(hitRate * 100) / 100,
      namespaceStats,
    };
  }

  /**
   * Clear all caches (use with caution)
   */
  async clearAllCaches(): Promise<void> {
    if (!this.redis) return;

    await this.redis.flushdb();
    this.logger.warn('All caches cleared');
  }

  /**
   * Stop all warming intervals (for cleanup)
   */
  stopWarmingIntervals(): void {
    for (const [namespace, interval] of this.warmingIntervals) {
      clearInterval(interval);
      this.logger.debug(`Stopped warming interval: ${namespace}`);
    }
    this.warmingIntervals.clear();
  }
}

/**
 * Cache invalidation patterns for common operations
 */
export const CacheInvalidationPatterns = {
  /**
   * Patterns to invalidate when a canvas is modified
   */
  onCanvasUpdate: (canvasId: string, folderId?: string): string[] => [
    CacheKey.canvas.byId(canvasId),
    CacheKey.canvas.data(canvasId),
    CacheKey.canvas.stats(canvasId),
    ...(folderId ? [`${CACHE_NAMESPACES.CANVAS}:list:${folderId}:*`] : []),
  ],

  /**
   * Patterns to invalidate when a canvas is deleted
   */
  onCanvasDelete: (canvasId: string, folderId?: string, workspaceId?: string): string[] => [
    `${CACHE_NAMESPACES.CANVAS}:${canvasId}*`,
    `${CACHE_NAMESPACES.PERMISSION_CANVAS}:${canvasId}:*`,
    `${CACHE_NAMESPACES.REALTIME}:*:${canvasId}`,
    ...(folderId ? [`${CACHE_NAMESPACES.CANVAS}:list:${folderId}:*`] : []),
    ...(workspaceId ? [CacheKey.workspace.stats(workspaceId)] : []),
  ],

  /**
   * Patterns to invalidate when folder structure changes
   */
  onFolderUpdate: (folderId: string, workspaceId: string): string[] => [
    CacheKey.folder.byId(folderId),
    CacheKey.folder.children(folderId),
    CacheKey.folder.tree(workspaceId),
    `${CACHE_NAMESPACES.CANVAS}:list:${folderId}:*`,
  ],

  /**
   * Patterns to invalidate when permissions change
   */
  onPermissionChange: (canvasId: string, userId?: string, teamId?: string): string[] => [
    `${CACHE_NAMESPACES.PERMISSION_CANVAS}:${canvasId}:*`,
    ...(userId ? [CacheKey.permission.user(userId)] : []),
    ...(teamId ? [`${CACHE_NAMESPACES.PERMISSION_TEAM}:${teamId}:*`] : []),
  ],

  /**
   * Patterns to invalidate when user data changes
   */
  onUserUpdate: (userId: string): string[] => [
    CacheKey.user.byId(userId),
    CacheKey.user.prefs(userId),
    CacheKey.user.workspaces(userId),
    CacheKey.permission.user(userId),
  ],

  /**
   * Patterns to invalidate when workspace membership changes
   */
  onWorkspaceMembershipChange: (workspaceId: string, userId: string): string[] => [
    CacheKey.workspace.members(workspaceId),
    CacheKey.workspace.stats(workspaceId),
    CacheKey.user.workspaces(userId),
    CacheKey.permission.user(userId),
  ],
};

export default cacheConfig;
