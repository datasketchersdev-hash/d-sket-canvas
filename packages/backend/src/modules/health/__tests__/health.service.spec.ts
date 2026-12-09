import { Test, TestingModule } from '@nestjs/testing';
import { ConfigService } from '@nestjs/config';
import { ServiceUnavailableException } from '@nestjs/common';
import { getDataSourceToken } from '@nestjs/typeorm';

import { HealthService } from '../health.service';
import { RedisConfigService } from '../../../common/config/redis.config';

// Minimal S3Client mock
jest.mock('@aws-sdk/client-s3', () => {
  const mockSend = jest.fn();
  return {
    S3Client: jest.fn().mockImplementation(() => ({ send: mockSend })),
    HeadBucketCommand: jest.fn().mockImplementation(input => ({ input })),
    __mockSend: mockSend,
  };
});

import * as S3Module from '@aws-sdk/client-s3';
const mockS3Send = (S3Module as any).__mockSend as jest.Mock;

/**
 * HealthService Unit Tests
 */
describe('HealthService', () => {
  let service: HealthService;

  const mockRedisClient = {
    ping: jest.fn(),
    info: jest.fn(),
  };

  const mockDataSource = {
    isInitialized: true,
    query: jest.fn(),
    driver: {
      master: {
        pool: {
          size: 10,
          pending: 0,
          idleCount: 5,
        },
      },
    },
    options: {
      database: 'test_db',
      type: 'postgres',
    },
  };

  const mockRedisConfigService = {
    getClient: jest.fn().mockReturnValue(mockRedisClient),
  };

  // Default: local storage (no S3 check)
  const mockConfigService = {
    get: jest.fn((key: string) => {
      if (key === 'STORAGE_PROVIDER') return 'local';
      return undefined;
    }),
  };

  beforeEach(async () => {
    jest.clearAllMocks();

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        HealthService,
        {
          provide: getDataSourceToken(),
          useValue: mockDataSource,
        },
        {
          provide: RedisConfigService,
          useValue: mockRedisConfigService,
        },
        {
          provide: ConfigService,
          useValue: mockConfigService,
        },
      ],
    }).compile();

    service = module.get<HealthService>(HealthService);
  });

  // ──────────────────────────────────────────────────────────────────────────
  // getHealthStatus
  // ──────────────────────────────────────────────────────────────────────────
  describe('getHealthStatus', () => {
    it('should return healthy when DB + Redis + Storage are up', async () => {
      mockDataSource.query.mockResolvedValue([{ 1: 1 }]);
      mockRedisClient.ping.mockResolvedValue('PONG');
      mockRedisClient.info.mockResolvedValue(
        'redis_version:7.0.0\r\nconnected_clients:5\r\nused_memory_human:1M\r\nmaxmemory_human:100M\r\nuptime_in_seconds:3600\r\n',
      );
      jest.spyOn(service, 'checkMemory').mockReturnValue({
        status: 'ok',
        heapUsed: 50,
        heapTotal: 100,
        rss: 120,
        external: 10,
        usagePercent: 50,
      });

      const result = await service.getHealthStatus();

      expect(result.status).toBe('healthy');
      expect(result.checks.database.status).toBe('up');
      expect(result.checks.redis.status).toBe('up');
      expect(result.checks.storage.status).toBe('up');
      expect(result.checks.memory.status).toBe('ok');
      expect(result.checks.uptime).toBeGreaterThanOrEqual(0);
    });

    it('should return unhealthy when database is down', async () => {
      mockDataSource.query.mockRejectedValue(new Error('Connection refused'));
      mockRedisClient.ping.mockResolvedValue('PONG');
      mockRedisClient.info.mockResolvedValue('redis_version:7.0.0\r\n');

      const result = await service.getHealthStatus();

      expect(result.status).toBe('unhealthy');
      expect(result.checks.database.status).toBe('down');
    });

    it('should return unhealthy when redis is down', async () => {
      mockDataSource.query.mockResolvedValue([{ 1: 1 }]);
      mockRedisClient.ping.mockRejectedValue(new Error('Connection refused'));

      const result = await service.getHealthStatus();

      expect(result.status).toBe('unhealthy');
      expect(result.checks.redis.status).toBe('down');
    });

    it('should return degraded when memory is in warning state', async () => {
      mockDataSource.query.mockResolvedValue([{ 1: 1 }]);
      mockRedisClient.ping.mockResolvedValue('PONG');
      mockRedisClient.info.mockResolvedValue('redis_version:7.0.0\r\n');
      jest.spyOn(service, 'checkMemory').mockReturnValue({
        status: 'warning',
        heapUsed: 75,
        heapTotal: 100,
        rss: 150,
        external: 10,
        usagePercent: 75,
      });

      const result = await service.getHealthStatus();

      expect(result.status).toBe('degraded');
    });
  });

  // ──────────────────────────────────────────────────────────────────────────
  // checkDatabase
  // ──────────────────────────────────────────────────────────────────────────
  describe('checkDatabase', () => {
    it('should return up status with response time', async () => {
      mockDataSource.query.mockResolvedValue([{ 1: 1 }]);

      const result = await service.checkDatabase();

      expect(result.status).toBe('up');
      expect(result.responseTime).toBeGreaterThanOrEqual(0);
      expect(result.details?.database).toBe('test_db');
      expect(result.details?.type).toBe('postgres');
    });

    it('should return down status when database is not initialized', async () => {
      const uninitDataSource = { ...mockDataSource, isInitialized: false };

      const module: TestingModule = await Test.createTestingModule({
        providers: [
          HealthService,
          { provide: getDataSourceToken(), useValue: uninitDataSource },
          { provide: RedisConfigService, useValue: mockRedisConfigService },
          { provide: ConfigService, useValue: mockConfigService },
        ],
      }).compile();

      const svc = module.get<HealthService>(HealthService);
      const result = await svc.checkDatabase();

      expect(result.status).toBe('down');
      expect(result.error).toBe('Database connection not initialized');
    });

    it('should return down status with error on query failure', async () => {
      mockDataSource.query.mockRejectedValue(new Error('Query timeout'));

      const result = await service.checkDatabase();

      expect(result.status).toBe('down');
      expect(result.error).toBe('Query timeout');
    });

    it('should include pool details when available', async () => {
      mockDataSource.query.mockResolvedValue([{ 1: 1 }]);

      const result = await service.checkDatabase();

      expect(result.details?.poolSize).toBe(10);
      expect(result.details?.poolPending).toBe(0);
      expect(result.details?.poolIdleCount).toBe(5);
    });
  });

  // ──────────────────────────────────────────────────────────────────────────
  // checkRedis
  // ──────────────────────────────────────────────────────────────────────────
  describe('checkRedis', () => {
    it('should return up status with response time and details', async () => {
      mockRedisClient.ping.mockResolvedValue('PONG');
      mockRedisClient.info.mockResolvedValue(
        'redis_version:7.0.0\r\nconnected_clients:5\r\nused_memory_human:1M\r\nmaxmemory_human:100M\r\nuptime_in_seconds:3600\r\n',
      );

      const result = await service.checkRedis();

      expect(result.status).toBe('up');
      expect(result.details?.version).toBe('7.0.0');
      expect(result.details?.connectedClients).toBe(5);
    });

    it('should return down status on ping failure', async () => {
      mockRedisClient.ping.mockRejectedValue(new Error('Connection refused'));

      const result = await service.checkRedis();

      expect(result.status).toBe('down');
      expect(result.error).toBe('Connection refused');
    });

    it('should return down status on unexpected ping response', async () => {
      mockRedisClient.ping.mockResolvedValue('UNEXPECTED');

      const result = await service.checkRedis();

      expect(result.status).toBe('down');
      expect(result.error).toContain('Unexpected PING response');
    });
  });

  // ──────────────────────────────────────────────────────────────────────────
  // checkStorage
  // ──────────────────────────────────────────────────────────────────────────
  describe('checkStorage', () => {
    it('should return up for local storage without remote check', async () => {
      // mockConfigService already returns 'local' for STORAGE_PROVIDER
      const result = await service.checkStorage();

      expect(result.status).toBe('up');
      expect(result.details?.provider).toBe('local');
    });

    it('should return up for s3 provider when HeadBucket succeeds', async () => {
      const s3Config = {
        get: jest.fn((key: string) => {
          const map: Record<string, string> = {
            STORAGE_PROVIDER: 's3',
            S3_ENDPOINT: 'http://localhost:9000',
            S3_REGION: 'us-east-1',
            S3_ACCESS_KEY: 'minioadmin',
            S3_SECRET_KEY: 'minioadmin',
            S3_BUCKET: 'test-bucket',
            S3_USE_SSL: 'false',
          };
          return map[key];
        }),
      };

      const module = await Test.createTestingModule({
        providers: [
          HealthService,
          { provide: getDataSourceToken(), useValue: mockDataSource },
          { provide: RedisConfigService, useValue: mockRedisConfigService },
          { provide: ConfigService, useValue: s3Config },
        ],
      }).compile();

      const s3Service = module.get<HealthService>(HealthService);

      mockS3Send.mockResolvedValue({});

      const result = await s3Service.checkStorage();

      expect(result.status).toBe('up');
      expect(result.details?.provider).toBe('s3');
      expect(result.details?.bucket).toBe('test-bucket');
    });

    it('should return down for s3 provider when HeadBucket fails', async () => {
      const s3Config = {
        get: jest.fn((key: string) => {
          const map: Record<string, string> = {
            STORAGE_PROVIDER: 's3',
            S3_ENDPOINT: 'http://localhost:9000',
            S3_REGION: 'us-east-1',
            S3_ACCESS_KEY: 'minioadmin',
            S3_SECRET_KEY: 'minioadmin',
            S3_BUCKET: 'test-bucket',
            S3_USE_SSL: 'false',
          };
          return map[key];
        }),
      };

      const module = await Test.createTestingModule({
        providers: [
          HealthService,
          { provide: getDataSourceToken(), useValue: mockDataSource },
          { provide: RedisConfigService, useValue: mockRedisConfigService },
          { provide: ConfigService, useValue: s3Config },
        ],
      }).compile();

      const s3Service = module.get<HealthService>(HealthService);

      mockS3Send.mockRejectedValue(new Error('NoSuchBucket'));

      const result = await s3Service.checkStorage();

      expect(result.status).toBe('down');
      expect(result.error).toBe('NoSuchBucket');
    });
  });

  // ──────────────────────────────────────────────────────────────────────────
  // checkMemory
  // ──────────────────────────────────────────────────────────────────────────
  describe('checkMemory', () => {
    it('should return memory usage statistics', () => {
      const result = service.checkMemory();

      expect(result.status).toBeDefined();
      expect(result.heapUsed).toBeGreaterThan(0);
      expect(result.heapTotal).toBeGreaterThan(0);
      expect(result.external).toBeGreaterThanOrEqual(0);
      expect(result.rss).toBeGreaterThan(0);
      expect(result.usagePercent).toBeGreaterThan(0);
      expect(result.usagePercent).toBeLessThanOrEqual(100);
    });

    it('should return valid status string', () => {
      const result = service.checkMemory();
      expect(['ok', 'warning', 'critical']).toContain(result.status);
    });
  });

  // ──────────────────────────────────────────────────────────────────────────
  // checkTosspaymentsWebhookSecret (#1153)
  // ──────────────────────────────────────────────────────────────────────────
  describe('checkTosspaymentsWebhookSecret', () => {
    async function makeServiceWithSecret(secret: string | undefined): Promise<HealthService> {
      const cfg = {
        get: jest.fn((key: string) => {
          if (key === 'TOSSPAYMENTS_WEBHOOK_SECRET') return secret;
          if (key === 'STORAGE_PROVIDER') return 'local';
          return undefined;
        }),
      };
      const mod = await Test.createTestingModule({
        providers: [
          HealthService,
          { provide: getDataSourceToken(), useValue: mockDataSource },
          { provide: RedisConfigService, useValue: mockRedisConfigService },
          { provide: ConfigService, useValue: cfg },
        ],
      }).compile();
      return mod.get<HealthService>(HealthService);
    }

    it('returns "not configured" / "missing" when env var is absent', async () => {
      const svc = await makeServiceWithSecret(undefined);
      const result = svc.checkTosspaymentsWebhookSecret();
      expect(result.webhookSecret).toBe('not configured');
      expect(result.secretLength).toBe('missing');
    });

    it('returns "not configured" / "missing" when env var is empty string', async () => {
      const svc = await makeServiceWithSecret('');
      const result = svc.checkTosspaymentsWebhookSecret();
      expect(result.webhookSecret).toBe('not configured');
      expect(result.secretLength).toBe('missing');
    });

    it('returns "not configured" / "too short" when secret is shorter than 16 chars', async () => {
      const svc = await makeServiceWithSecret('short');
      const result = svc.checkTosspaymentsWebhookSecret();
      expect(result.webhookSecret).toBe('not configured');
      expect(result.secretLength).toBe('too short');
    });

    it('returns "configured" / "ok" when secret is exactly 16 chars', async () => {
      const svc = await makeServiceWithSecret('a'.repeat(16));
      const result = svc.checkTosspaymentsWebhookSecret();
      expect(result.webhookSecret).toBe('configured');
      expect(result.secretLength).toBe('ok');
    });

    it('returns "configured" / "ok" when secret is longer than 16 chars', async () => {
      const svc = await makeServiceWithSecret('webhook_secret_key_32_chars_long!');
      const result = svc.checkTosspaymentsWebhookSecret();
      expect(result.webhookSecret).toBe('configured');
      expect(result.secretLength).toBe('ok');
    });

    it('does NOT expose the secret value in the result', async () => {
      const secret = 'super_secret_webhook_key_12345';
      const svc = await makeServiceWithSecret(secret);
      const result = svc.checkTosspaymentsWebhookSecret();
      const resultStr = JSON.stringify(result);
      expect(resultStr).not.toContain(secret);
    });

    it('is included in getHealthStatus() response', async () => {
      mockDataSource.query.mockResolvedValue([{ 1: 1 }]);
      mockRedisClient.ping.mockResolvedValue('PONG');
      mockRedisClient.info.mockResolvedValue('redis_version:7.0.0\r\n');

      // Default mockConfigService returns undefined for TOSSPAYMENTS_WEBHOOK_SECRET
      const status = await service.getHealthStatus();
      expect(status.checks.tosspayments).toBeDefined();
      expect(status.checks.tosspayments.webhookSecret).toBe('not configured');
    });
  });

  // ──────────────────────────────────────────────────────────────────────────
  // isAlive
  // ──────────────────────────────────────────────────────────────────────────
  describe('isAlive', () => {
    it('should return ok status with timestamp', () => {
      const result = service.isAlive();

      expect(result.status).toBe('ok');
      expect(new Date(result.timestamp)).toBeInstanceOf(Date);
    });
  });

  // ──────────────────────────────────────────────────────────────────────────
  // isReady (DB + Redis + Storage)
  // ──────────────────────────────────────────────────────────────────────────
  describe('isReady', () => {
    it('should return ready=true when DB + Redis + Storage are all up', async () => {
      mockDataSource.query.mockResolvedValue([{ 1: 1 }]);
      mockRedisClient.ping.mockResolvedValue('PONG');
      mockRedisClient.info.mockResolvedValue('redis_version:7.0.0\r\n');

      const result = await service.isReady();

      expect(result.ready).toBe(true);
      expect(result.database).toBe(true);
      expect(result.redis).toBe(true);
      expect(result.storage).toBe(true);
      expect(result.timestamp).toBeDefined();
    });

    it('should throw 503 when database is down', async () => {
      mockDataSource.query.mockRejectedValue(new Error('Connection refused'));
      mockRedisClient.ping.mockResolvedValue('PONG');
      mockRedisClient.info.mockResolvedValue('redis_version:7.0.0\r\n');

      await expect(service.isReady()).rejects.toThrow(ServiceUnavailableException);
    });

    it('should throw 503 when redis is down', async () => {
      mockDataSource.query.mockResolvedValue([{ 1: 1 }]);
      mockRedisClient.ping.mockRejectedValue(new Error('Connection refused'));

      await expect(service.isReady()).rejects.toThrow(ServiceUnavailableException);
    });

    it('should throw 503 when both DB and Redis are down', async () => {
      mockDataSource.query.mockRejectedValue(new Error('DB down'));
      mockRedisClient.ping.mockRejectedValue(new Error('Redis down'));

      await expect(service.isReady()).rejects.toThrow(ServiceUnavailableException);
    });

    it('503 response body should include component status and message', async () => {
      mockDataSource.query.mockRejectedValue(new Error('DB down'));
      mockRedisClient.ping.mockResolvedValue('PONG');
      mockRedisClient.info.mockResolvedValue('redis_version:7.0.0\r\n');

      try {
        await service.isReady();
        fail('Should have thrown');
      } catch (err) {
        expect(err).toBeInstanceOf(ServiceUnavailableException);
        const response = (err as ServiceUnavailableException).getResponse() as any;
        expect(response.ready).toBe(false);
        expect(response.database).toBe(false);
        expect(response.redis).toBe(true);
        expect(response.storage).toBe(true);
        expect(response.message).toContain('database');
      }
    });

    it('should include storage=true when using local storage (no S3)', async () => {
      mockDataSource.query.mockResolvedValue([{ 1: 1 }]);
      mockRedisClient.ping.mockResolvedValue('PONG');
      mockRedisClient.info.mockResolvedValue('redis_version:7.0.0\r\n');

      const result = await service.isReady();

      expect(result.storage).toBe(true); // local storage always up
    });
  });
});
