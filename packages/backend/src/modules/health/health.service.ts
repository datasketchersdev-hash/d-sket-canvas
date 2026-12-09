import { Injectable, Logger, ServiceUnavailableException } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import { ConfigService } from '@nestjs/config';
import { S3Client, HeadBucketCommand } from '@aws-sdk/client-s3';
import { RedisConfigService } from '@/common/config/redis.config';

/**
 * Health status response
 */
export interface HealthStatus {
  status: 'healthy' | 'unhealthy' | 'degraded';
  timestamp: string;
  checks: {
    database: ServiceHealth;
    redis: ServiceHealth;
    storage: ServiceHealth;
    memory: MemoryHealth;
    tosspayments: TosspaymentsSecretHealth;
    uptime: number;
  };
}

/**
 * Service health details
 */
export interface ServiceHealth {
  status: 'up' | 'down';
  responseTime?: number;
  error?: string;
  details?: Record<string, unknown>;
}

/**
 * TossPayments webhook secret configuration health.
 * The secret value is never included — only presence and length are reported.
 */
export interface TosspaymentsSecretHealth {
  /** 'configured' when env var is present and meets minimum length; 'not configured' otherwise */
  webhookSecret: 'configured' | 'not configured';
  /** 'ok' when length >= MIN_WEBHOOK_SECRET_LENGTH; 'too short' when set but too short; 'missing' when absent */
  secretLength: 'ok' | 'too short' | 'missing';
}

/**
 * Memory health details
 */
export interface MemoryHealth {
  status: 'ok' | 'warning' | 'critical';
  heapUsed: number;
  heapTotal: number;
  external: number;
  rss: number;
  usagePercent: number;
}

/**
 * Memory thresholds
 */
const MEMORY_WARNING_THRESHOLD = 0.7; // 70%
const MEMORY_CRITICAL_THRESHOLD = 0.9; // 90%

/** Minimum acceptable length for TOSSPAYMENTS_WEBHOOK_SECRET (bytes). */
const MIN_WEBHOOK_SECRET_LENGTH = 16;

/**
 * Health Service
 *
 * Provides detailed health checks for all application components.
 */
@Injectable()
export class HealthService {
  private readonly logger = new Logger(HealthService.name);
  private readonly startTime = Date.now();

  /** S3/MinIO client (null when STORAGE_PROVIDER=local) */
  private readonly s3Client: S3Client | null;
  private readonly s3Bucket: string;
  private readonly isS3Provider: boolean;

  constructor(
    @InjectDataSource() private readonly dataSource: DataSource,
    private readonly redisConfigService: RedisConfigService,
    private readonly configService: ConfigService,
  ) {
    this.isS3Provider = (this.configService.get<string>('STORAGE_PROVIDER') ?? 'local') === 's3';

    if (this.isS3Provider) {
      const endpoint = this.configService.get<string>('S3_ENDPOINT') ?? '';
      const region = this.configService.get<string>('S3_REGION') ?? 'us-east-1';
      const accessKeyId = this.configService.get<string>('S3_ACCESS_KEY') ?? '';
      const secretAccessKey = this.configService.get<string>('S3_SECRET_KEY') ?? '';
      const useSSL = this.configService.get<string>('S3_USE_SSL') === 'true';

      this.s3Client = new S3Client({
        region,
        credentials: { accessKeyId, secretAccessKey },
        forcePathStyle: true,
        tls: useSSL,
        ...(endpoint ? { endpoint } : {}),
      });
      this.s3Bucket = this.configService.get<string>('S3_BUCKET') ?? '';
    } else {
      this.s3Client = null;
      this.s3Bucket = '';
    }
  }

  /**
   * Get comprehensive health status
   */
  async getHealthStatus(): Promise<HealthStatus> {
    const [database, redis, storage, memory] = await Promise.all([
      this.checkDatabase(),
      this.checkRedis(),
      this.checkStorage(),
      Promise.resolve(this.checkMemory()),
    ]);

    const tosspayments = this.checkTosspaymentsWebhookSecret();
    const uptime = Math.floor((Date.now() - this.startTime) / 1000);

    // Determine overall status
    let status: 'healthy' | 'unhealthy' | 'degraded' = 'healthy';

    if (database.status === 'down' || redis.status === 'down' || storage.status === 'down') {
      status = 'unhealthy';
    } else if (memory.status === 'critical') {
      status = 'degraded';
    } else if (memory.status === 'warning') {
      status = 'degraded';
    }

    return {
      status,
      timestamp: new Date().toISOString(),
      checks: {
        database,
        redis,
        storage,
        memory,
        tosspayments,
        uptime,
      },
    };
  }

  /**
   * Check database connection health
   */
  async checkDatabase(): Promise<ServiceHealth> {
    const startTime = Date.now();

    try {
      if (!this.dataSource.isInitialized) {
        return {
          status: 'down',
          error: 'Database connection not initialized',
        };
      }

      // Execute a simple query to verify connection
      await this.dataSource.query('SELECT 1');

      const responseTime = Date.now() - startTime;

      // Get connection pool status if available
      // TypeORM Driver는 특정 driver(Postgres 등)의 master pool 정보를 노출하지 않으므로
      // 알려진 shape의 협소 인터페이스로 캐스트한다 (#F5).
      interface DriverWithPool {
        master?: {
          pool?: {
            size?: number;
            pending?: number;
            idleCount?: number;
          };
        };
      }
      const driver = this.dataSource.driver as DriverWithPool;
      const poolDetails: Record<string, unknown> = {};

      if (driver.master?.pool) {
        poolDetails.poolSize = driver.master.pool.size;
        poolDetails.poolPending = driver.master.pool.pending;
        poolDetails.poolIdleCount = driver.master.pool.idleCount;
      }

      return {
        status: 'up',
        responseTime,
        details: {
          ...poolDetails,
          database: this.dataSource.options.database,
          type: this.dataSource.options.type,
        },
      };
    } catch (error) {
      const responseTime = Date.now() - startTime;
      this.logger.error(
        `Database health check failed: ${error instanceof Error ? error.message : error}`,
      );

      return {
        status: 'down',
        responseTime,
        error: error instanceof Error ? error.message : 'Unknown error',
      };
    }
  }

  /**
   * Check Redis connection health
   */
  async checkRedis(): Promise<ServiceHealth> {
    const startTime = Date.now();

    try {
      const client = this.redisConfigService.getClient();

      // Execute PING command
      const pong = await client.ping();
      const responseTime = Date.now() - startTime;

      if (pong !== 'PONG') {
        throw new ServiceUnavailableException(`Unexpected PING response: ${pong}`);
      }

      // Get Redis info — parse defensively; malformed info should not fail health check
      let details: Record<string, unknown> = {};
      try {
        const info = await client.info();
        if (typeof info !== 'string') {
          throw new TypeError(`Unexpected Redis INFO response type: ${typeof info}`);
        }
        const infoLines = info.split('\r\n');

        const extractInfo = (key: string): string | undefined => {
          const line = infoLines.find(l => l.startsWith(`${key}:`));
          return line?.split(':')[1]?.trim();
        };

        const parseIntSafe = (value: string | undefined): number => {
          const parsed = parseInt(value ?? '', 10);
          return isNaN(parsed) ? 0 : parsed;
        };

        details = {
          version: extractInfo('redis_version'),
          connectedClients: parseIntSafe(extractInfo('connected_clients')),
          usedMemory: extractInfo('used_memory_human'),
          maxMemory: extractInfo('maxmemory_human'),
          uptimeInSeconds: parseIntSafe(extractInfo('uptime_in_seconds')),
        };
      } catch (infoError) {
        this.logger.warn(
          `Redis INFO parsing failed (connection is still up): ${infoError instanceof Error ? infoError.message : infoError}`,
        );
      }

      return {
        status: 'up',
        responseTime,
        details,
      };
    } catch (error) {
      const responseTime = Date.now() - startTime;
      this.logger.error(
        `Redis health check failed: ${error instanceof Error ? error.message : error}`,
      );

      return {
        status: 'down',
        responseTime,
        error: error instanceof Error ? error.message : 'Unknown error',
      };
    }
  }

  /**
   * Check MinIO/S3 storage connectivity
   *
   * - STORAGE_PROVIDER=local → always returns 'up' (no remote check)
   * - STORAGE_PROVIDER=s3   → HeadBucket to verify bucket access
   */
  async checkStorage(): Promise<ServiceHealth> {
    if (!this.isS3Provider || !this.s3Client) {
      return {
        status: 'up',
        details: { provider: 'local', message: 'Local storage — no remote check needed' },
      };
    }

    const startTime = Date.now();

    try {
      await this.s3Client.send(new HeadBucketCommand({ Bucket: this.s3Bucket }));
      const responseTime = Date.now() - startTime;

      return {
        status: 'up',
        responseTime,
        details: { provider: 's3', bucket: this.s3Bucket },
      };
    } catch (error) {
      const responseTime = Date.now() - startTime;
      const errorMessage = error instanceof Error ? error.message : 'Unknown error';
      this.logger.error(`Storage health check failed: ${errorMessage}`);

      return {
        status: 'down',
        responseTime,
        error: errorMessage,
        details: { provider: 's3', bucket: this.s3Bucket },
      };
    }
  }

  /**
   * Check memory usage
   */
  checkMemory(): MemoryHealth {
    const memUsage = process.memoryUsage();

    const heapUsed = memUsage.heapUsed;
    const heapTotal = memUsage.heapTotal;
    const usagePercent = heapUsed / heapTotal;

    let status: 'ok' | 'warning' | 'critical' = 'ok';

    if (usagePercent >= MEMORY_CRITICAL_THRESHOLD) {
      status = 'critical';
      this.logger.warn(`Memory usage critical: ${(usagePercent * 100).toFixed(1)}%`);
    } else if (usagePercent >= MEMORY_WARNING_THRESHOLD) {
      status = 'warning';
      this.logger.warn(`Memory usage warning: ${(usagePercent * 100).toFixed(1)}%`);
    }

    return {
      status,
      heapUsed: Math.round(heapUsed / 1024 / 1024), // MB
      heapTotal: Math.round(heapTotal / 1024 / 1024), // MB
      external: Math.round(memUsage.external / 1024 / 1024), // MB
      rss: Math.round(memUsage.rss / 1024 / 1024), // MB
      usagePercent: Math.round(usagePercent * 100),
    };
  }

  /**
   * Check TossPayments webhook secret configuration.
   *
   * Only verifies that the env var is present and meets the minimum length.
   * The secret value is NEVER included in the result.
   */
  checkTosspaymentsWebhookSecret(): TosspaymentsSecretHealth {
    const secret = this.configService.get<string>('TOSSPAYMENTS_WEBHOOK_SECRET') ?? '';

    if (!secret) {
      return { webhookSecret: 'not configured', secretLength: 'missing' };
    }

    if (secret.length < MIN_WEBHOOK_SECRET_LENGTH) {
      return { webhookSecret: 'not configured', secretLength: 'too short' };
    }

    return { webhookSecret: 'configured', secretLength: 'ok' };
  }

  /**
   * Simple liveness check
   */
  isAlive(): { status: string; timestamp: string } {
    return {
      status: 'ok',
      timestamp: new Date().toISOString(),
    };
  }

  /**
   * Readiness check — DB + Redis + Storage must all be connected.
   *
   * Returns 200 with `{ ready: true }` when healthy.
   * Throws ServiceUnavailableException (503) when any component is down.
   */
  async isReady(): Promise<{
    ready: boolean;
    database: boolean;
    redis: boolean;
    storage: boolean;
    timestamp: string;
  }> {
    const [dbHealth, redisHealth, storageHealth] = await Promise.all([
      this.checkDatabase(),
      this.checkRedis(),
      this.checkStorage(),
    ]);

    const database = dbHealth.status === 'up';
    const redis = redisHealth.status === 'up';
    const storage = storageHealth.status === 'up';
    const ready = database && redis && storage;

    if (!ready) {
      const failed = [!database && 'database', !redis && 'redis', !storage && 'storage']
        .filter(Boolean)
        .join(', ');

      throw new ServiceUnavailableException({
        ready: false,
        database,
        redis,
        storage,
        timestamp: new Date().toISOString(),
        message: `Service not ready — dependencies down: ${failed}`,
      });
    }

    return {
      ready: true,
      database,
      redis,
      storage,
      timestamp: new Date().toISOString(),
    };
  }
}
