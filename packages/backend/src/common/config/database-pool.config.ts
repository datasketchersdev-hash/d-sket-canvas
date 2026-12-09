import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { TypeOrmModuleOptions } from '@nestjs/typeorm';

/**
 * Database pool configuration options
 */
export interface DatabasePoolOptions {
  /** Maximum number of connections in the pool */
  max: number;
  /** Minimum number of connections to maintain */
  min: number;
  /** Connection acquire timeout (ms) */
  acquireTimeoutMillis: number;
  /** Create connection timeout (ms) */
  createTimeoutMillis: number;
  /** Idle timeout before connection is released (ms) */
  idleTimeoutMillis: number;
  /** How often to check for idle connections (ms) */
  reapIntervalMillis: number;
  /** Whether to create connections lazily */
  createRetryIntervalMillis: number;
  /** Statement timeout (ms) - prevents long-running queries */
  statementTimeout: number;
  /** Query timeout (ms) */
  queryTimeout: number;
  /** Connection timeout (ms) */
  connectionTimeout: number;
}

type DatabasePoolConfigSource = (key: string) => unknown;

function toNumber(value: unknown): number | undefined {
  if (typeof value === 'number' && Number.isFinite(value)) {
    return value;
  }

  if (typeof value !== 'string') {
    return undefined;
  }

  const parsed = parseInt(value.trim(), 10);
  return Number.isFinite(parsed) ? parsed : undefined;
}

export function getDatabasePoolOptions(
  source: DatabasePoolConfigSource,
  nodeEnv: string = 'development',
): DatabasePoolOptions {
  const preset = POOL_PRESETS[nodeEnv] || {};
  const envOverrides: Partial<DatabasePoolOptions> = {};

  const maxConnections = toNumber(source('DATABASE_POOL_MAX'));
  if (maxConnections !== undefined) envOverrides.max = maxConnections;

  const minConnections = toNumber(source('DATABASE_POOL_MIN'));
  if (minConnections !== undefined) envOverrides.min = minConnections;

  const statementTimeout = toNumber(source('DATABASE_STATEMENT_TIMEOUT'));
  if (statementTimeout !== undefined) envOverrides.statementTimeout = statementTimeout;

  const queryTimeout = toNumber(source('DATABASE_QUERY_TIMEOUT'));
  if (queryTimeout !== undefined) envOverrides.queryTimeout = queryTimeout;

  const connectionTimeout = toNumber(source('DATABASE_CONNECTION_TIMEOUT'));
  if (connectionTimeout !== undefined) envOverrides.connectionTimeout = connectionTimeout;

  const idleTimeout = toNumber(source('DATABASE_IDLE_TIMEOUT'));
  if (idleTimeout !== undefined) envOverrides.idleTimeoutMillis = idleTimeout;

  return {
    ...DEFAULT_POOL_OPTIONS,
    ...preset,
    ...envOverrides,
  };
}

export function getTypeOrmPoolConfigFromSource(
  source: DatabasePoolConfigSource,
  nodeEnv: string = 'development',
): Partial<TypeOrmModuleOptions> {
  const poolOptions = getDatabasePoolOptions(source, nodeEnv);

  const retryAttempts =
    toNumber(source('DATABASE_RETRY_ATTEMPTS')) ?? (nodeEnv === 'production' ? 10 : 3);
  const retryDelay = toNumber(source('DATABASE_RETRY_DELAY')) ?? 3000;

  return {
    extra: {
      // Pool configuration
      max: poolOptions.max,
      min: poolOptions.min,
      idleTimeoutMillis: poolOptions.idleTimeoutMillis,
      acquireTimeoutMillis: poolOptions.acquireTimeoutMillis,
      createTimeoutMillis: poolOptions.createTimeoutMillis,
      reapIntervalMillis: poolOptions.reapIntervalMillis,
      createRetryIntervalMillis: poolOptions.createRetryIntervalMillis,

      // PostgreSQL-specific settings
      statement_timeout: poolOptions.statementTimeout,
      query_timeout: poolOptions.queryTimeout,
      connectionTimeoutMillis: poolOptions.connectionTimeout,

      // Connection parameters
      application_name: `dsket-canvas-${nodeEnv}`,
      client_encoding: 'UTF8',

      // Performance settings
      keepAlive: true,
      keepAliveInitialDelayMillis: 10000,
    },

    retryAttempts,
    retryDelay,
    maxQueryExecutionTime: poolOptions.statementTimeout,
  };
}

/**
 * Environment-specific pool presets
 */
export const POOL_PRESETS: Record<string, Partial<DatabasePoolOptions>> = {
  development: {
    max: 5,
    min: 1,
    acquireTimeoutMillis: 30000,
    createTimeoutMillis: 30000,
    idleTimeoutMillis: 30000,
    reapIntervalMillis: 1000,
    createRetryIntervalMillis: 200,
    statementTimeout: 60000, // 60 seconds
    queryTimeout: 30000, // 30 seconds
    connectionTimeout: 10000, // 10 seconds
  },
  test: {
    max: 3,
    min: 1,
    acquireTimeoutMillis: 10000,
    createTimeoutMillis: 10000,
    idleTimeoutMillis: 10000,
    reapIntervalMillis: 500,
    createRetryIntervalMillis: 100,
    statementTimeout: 30000, // 30 seconds
    queryTimeout: 10000, // 10 seconds
    connectionTimeout: 5000, // 5 seconds
  },
  staging: {
    max: 10,
    min: 2,
    acquireTimeoutMillis: 20000,
    createTimeoutMillis: 20000,
    idleTimeoutMillis: 60000,
    reapIntervalMillis: 1000,
    createRetryIntervalMillis: 200,
    statementTimeout: 30000, // 30 seconds
    queryTimeout: 20000, // 20 seconds
    connectionTimeout: 10000, // 10 seconds
  },
  production: {
    max: 20,
    min: 5,
    acquireTimeoutMillis: 10000,
    createTimeoutMillis: 10000,
    idleTimeoutMillis: 300000, // 5 minutes
    reapIntervalMillis: 1000,
    createRetryIntervalMillis: 200,
    statementTimeout: 15000, // 15 seconds
    queryTimeout: 10000, // 10 seconds
    connectionTimeout: 5000, // 5 seconds
  },
};

/**
 * Default pool options (fallback)
 */
export const DEFAULT_POOL_OPTIONS: DatabasePoolOptions = {
  max: 10,
  min: 2,
  acquireTimeoutMillis: 20000,
  createTimeoutMillis: 20000,
  idleTimeoutMillis: 60000,
  reapIntervalMillis: 1000,
  createRetryIntervalMillis: 200,
  statementTimeout: 30000,
  queryTimeout: 20000,
  connectionTimeout: 10000,
};

/**
 * Database pool configuration service
 *
 * Provides environment-aware connection pool settings optimized for:
 * - Connection utilization
 * - Resource management
 * - Query timeout protection
 * - Idle connection cleanup
 *
 * @example
 * ```typescript
 * // In your TypeORM configuration
 * const poolConfig = databasePoolConfig.getPoolOptions();
 * const typeOrmOptions = {
 *   ...baseOptions,
 *   extra: poolConfig.extra,
 * };
 * ```
 */
@Injectable()
export class DatabasePoolConfig {
  private readonly logger = new Logger(DatabasePoolConfig.name);
  private readonly environment: string;
  private readonly poolOptions: DatabasePoolOptions;

  constructor(private readonly configService: ConfigService) {
    this.environment = this.configService.get<string>('nodeEnv') || 'development';
    this.poolOptions = getDatabasePoolOptions((key: string) => this.configService.get(key), this.environment);
    this.logPoolConfiguration();
  }

  /**
   * Build pool options based on environment and overrides
   */
  private buildPoolOptions(): DatabasePoolOptions {
    return getDatabasePoolOptions((key: string) => this.configService.get(key), this.environment);
  }

  /**
   * Log the current pool configuration
   */
  private logPoolConfiguration(): void {
    this.logger.log(`Database pool configuration for ${this.environment}:`);
    this.logger.log(`  Max connections: ${this.poolOptions.max}`);
    this.logger.log(`  Min connections: ${this.poolOptions.min}`);
    this.logger.log(`  Statement timeout: ${this.poolOptions.statementTimeout}ms`);
    this.logger.log(`  Idle timeout: ${this.poolOptions.idleTimeoutMillis}ms`);
  }

  /**
   * Get the current pool options
   */
  getPoolOptions(): DatabasePoolOptions {
    return { ...this.poolOptions };
  }

  /**
   * Get TypeORM-compatible pool configuration
   */
  getTypeOrmPoolConfig(): Partial<TypeOrmModuleOptions> {
    return getTypeOrmPoolConfigFromSource(
      (key: string) => this.configService.get(key),
      this.environment,
    );
  }

  /**
   * Get recommended pool size based on available CPU cores
   */
  static getRecommendedPoolSize(): number {
    // eslint-disable-next-line @typescript-eslint/no-var-requires
    const cpuCount = require('os').cpus().length;
    // Formula: (core_count * 2) + 1
    // This is a common recommendation for I/O-bound applications
    return cpuCount * 2 + 1;
  }

  /**
   * Calculate optimal pool size based on workload
   *
   * @param expectedConcurrency Expected concurrent requests
   * @param avgQueryTime Average query execution time in ms
   * @param targetLatency Target response latency in ms
   */
  static calculateOptimalPoolSize(
    expectedConcurrency: number,
    avgQueryTime: number = 50,
    _targetLatency: number = 200,
  ): number {
    // Little's Law: L = lambda * W
    // Pool size = arrival rate * response time
    const arrivalRate = expectedConcurrency / 1000; // requests per ms
    const responseTime = avgQueryTime;

    const theoreticalMin = Math.ceil(arrivalRate * responseTime);
    const practicalMax = DatabasePoolConfig.getRecommendedPoolSize();

    // Add 20% buffer for bursts
    const withBuffer = Math.ceil(theoreticalMin * 1.2);

    return Math.min(Math.max(withBuffer, 5), practicalMax);
  }
}

/**
 * Connection pool health metrics
 */
export interface PoolHealthMetrics {
  /** Total connections in pool */
  totalConnections: number;
  /** Active/busy connections */
  activeConnections: number;
  /** Idle connections */
  idleConnections: number;
  /** Waiting requests */
  waitingRequests: number;
  /** Pool utilization percentage */
  utilization: number;
  /** Average wait time for connection (ms) */
  avgWaitTime: number;
}

/**
 * Helper to extract pool metrics from pg-pool
 *
 * @example
 * ```typescript
 * const pool = dataSource.driver.master;
 * const metrics = extractPoolMetrics(pool);
 * console.log(`Pool utilization: ${metrics.utilization}%`);
 * ```
 */
export function extractPoolMetrics(
  pool: { totalCount?: number; idleCount?: number; waitingCount?: number } | null | undefined,
): PoolHealthMetrics {
  if (!pool) {
    return {
      totalConnections: 0,
      activeConnections: 0,
      idleConnections: 0,
      waitingRequests: 0,
      utilization: 0,
      avgWaitTime: 0,
    };
  }

  const total = pool.totalCount || 0;
  const idle = pool.idleCount || 0;
  const waiting = pool.waitingCount || 0;
  const active = total - idle;

  return {
    totalConnections: total,
    activeConnections: active,
    idleConnections: idle,
    waitingRequests: waiting,
    utilization: total > 0 ? Math.round((active / total) * 100) : 0,
    avgWaitTime: 0, // Would need custom tracking
  };
}
