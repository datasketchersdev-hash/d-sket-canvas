import { Controller, Get, HttpCode, HttpStatus } from '@nestjs/common';
import { SkipThrottle } from '@nestjs/throttler';
import { ApiTags, ApiOperation, ApiResponse, ApiProperty } from '@nestjs/swagger';
import {
  HealthCheckService,
  HealthCheck,
  TypeOrmHealthIndicator,
  HealthCheckResult,
  HealthIndicatorResult,
  MemoryHealthIndicator,
  DiskHealthIndicator,
} from '@nestjs/terminus';
import { RedisHealthIndicator } from './indicators/redis.health';
import { MinioHealthIndicator } from './indicators/minio.health';
import { HealthService, HealthStatus } from './health.service';
import { Public } from '../auth/decorators/public.decorator';
import { SkipRateLimit } from '../../common/rate-limit';
import { CacheConfigService } from '../../common/config/cache.config';

/**
 * Live response DTO
 */
class LiveResponseDto {
  @ApiProperty({ example: 'ok' })
  status: string;

  @ApiProperty({ example: '2024-01-30T00:00:00.000Z' })
  timestamp: string;
}

/**
 * Ready response DTO
 */
class ReadyResponseDto {
  @ApiProperty({ example: true })
  ready: boolean;

  @ApiProperty({ example: true })
  database: boolean;

  @ApiProperty({ example: true })
  redis: boolean;

  @ApiProperty({ example: true })
  storage: boolean;

  @ApiProperty({ example: '2024-01-30T00:00:00.000Z' })
  timestamp: string;
}

@ApiTags('Health')
@Controller('health')
@Public() // Health endpoints should be public for monitoring
@SkipRateLimit() // Health endpoints: skip custom AI rate-limit guard
@SkipThrottle({ global: true, auth: true, ai: true, webhook: true }) // Health endpoints: skip ALL named throttlers (k8s probe 429 방지)
export class HealthController {
  constructor(
    private readonly health: HealthCheckService,
    private readonly healthService: HealthService,
    private readonly db: TypeOrmHealthIndicator,
    private readonly redis: RedisHealthIndicator,
    private readonly minio: MinioHealthIndicator,
    private readonly memory: MemoryHealthIndicator,
    private readonly disk: DiskHealthIndicator,
    private readonly cacheConfig: CacheConfigService,
  ) {}

  @Get()
  @HealthCheck()
  @ApiOperation({ summary: 'Full health check (liveness)' })
  @ApiResponse({ status: 200, description: 'All health checks passed' })
  @ApiResponse({ status: 503, description: 'One or more health checks failed' })
  async check(): Promise<HealthCheckResult> {
    return this.health.check([
      // Database health check
      (): Promise<HealthIndicatorResult> => this.db.pingCheck('database'),

      // Redis health check
      (): Promise<HealthIndicatorResult> => this.redis.isHealthy('redis'),

      // MinIO/S3 storage health check
      (): Promise<HealthIndicatorResult> => this.minio.isHealthy('storage'),

      // Memory health check (heap should not exceed 300MB)
      (): Promise<HealthIndicatorResult> => this.memory.checkHeap('memory_heap', 300 * 1024 * 1024),

      // Disk health check (should have at least 10% free space)
      (): Promise<HealthIndicatorResult> =>
        this.disk.checkStorage('disk', {
          path: '/',
          thresholdPercent: 0.9,
        }),
    ]);
  }

  @Get('liveness')
  @ApiOperation({ summary: 'Liveness probe for Kubernetes' })
  @ApiResponse({ status: 200, description: 'Application is alive' })
  liveness(): { status: string; timestamp: string } {
    return {
      status: 'ok',
      timestamp: new Date().toISOString(),
    };
  }

  @Get('readiness')
  @HealthCheck()
  @ApiOperation({ summary: 'Readiness probe for Kubernetes (Terminus)' })
  @ApiResponse({ status: 200, description: 'Application is ready' })
  @ApiResponse({ status: 503, description: 'Application is not ready' })
  async readiness(): Promise<HealthCheckResult> {
    return this.health.check([
      (): Promise<HealthIndicatorResult> => this.db.pingCheck('database'),
      (): Promise<HealthIndicatorResult> => this.redis.isHealthy('redis'),
      (): Promise<HealthIndicatorResult> => this.minio.isHealthy('storage'),
    ]);
  }

  /**
   * Simple liveness endpoint (GET /api/v1/health/live)
   * Fast check that the application is running
   */
  @Get('live')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Liveness check',
    description: 'Fast liveness check - returns 200 if the application process is running',
  })
  @ApiResponse({
    status: 200,
    description: 'Application is alive',
    type: LiveResponseDto,
  })
  live(): LiveResponseDto {
    return this.healthService.isAlive();
  }

  /**
   * Detailed readiness endpoint (GET /api/v1/health/ready)
   * Checks database and Redis connectivity
   */
  @Get('ready')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Readiness check',
    description: 'Checks if the application is ready to receive traffic (DB and Redis connected)',
  })
  @ApiResponse({
    status: 200,
    description: 'Application is ready',
    type: ReadyResponseDto,
  })
  @ApiResponse({
    status: 503,
    description: 'Application is not ready',
  })
  async ready(): Promise<ReadyResponseDto> {
    return this.healthService.isReady();
  }

  /**
   * Detailed health status (GET /api/v1/health/status)
   * Comprehensive health information for monitoring
   */
  @Get('status')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Detailed health status',
    description:
      'Returns comprehensive health information including all component statuses and metrics',
  })
  @ApiResponse({
    status: 200,
    description: 'Health status retrieved',
  })
  async status(): Promise<HealthStatus> {
    return this.healthService.getHealthStatus();
  }

  /**
   * Cache statistics (GET /api/v1/health/cache)
   * Returns cache performance metrics
   */
  @Get('cache')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Cache statistics',
    description:
      'Returns cache performance metrics including hit rate, keys count, and memory usage',
  })
  @ApiResponse({
    status: 200,
    description: 'Cache statistics retrieved',
  })
  async cacheStats(): Promise<unknown> {
    return this.cacheConfig.getCacheStats();
  }
}
