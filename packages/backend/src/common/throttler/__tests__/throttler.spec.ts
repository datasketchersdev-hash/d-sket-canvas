import { Test, TestingModule } from '@nestjs/testing';
import { ExecutionContext } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { ThrottlerModule } from '@nestjs/throttler';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { RedisThrottlerStorage } from '../redis-throttler.storage';
import { CustomThrottlerGuard } from '../throttler.guard';

/**
 * Throttler unit tests
 *
 * Covers:
 * 1. RedisThrottlerStorage — increment normal + Redis failure fail-open
 * 2. CustomThrottlerGuard — X-Forwarded-For tracker, WebSocket skip
 */

// ---------------------------------------------------------------------------
// RedisThrottlerStorage
// ---------------------------------------------------------------------------

describe('RedisThrottlerStorage', () => {
  let storage: RedisThrottlerStorage;

  const mockConfigService = {
    get: jest.fn((key: string, defaultVal?): unknown => defaultVal),
  };

  const mockRedisClient = {
    eval: jest.fn(),
    on: jest.fn(),
    connect: jest.fn().mockResolvedValue(undefined),
    quit: jest.fn().mockResolvedValue('OK'),
  };

  beforeEach(async () => {
    jest.clearAllMocks();
    mockConfigService.get.mockImplementation((key: string, defaultVal?): unknown => defaultVal);

    const module: TestingModule = await Test.createTestingModule({
      providers: [RedisThrottlerStorage, { provide: ConfigService, useValue: mockConfigService }],
    }).compile();

    storage = module.get<RedisThrottlerStorage>(RedisThrottlerStorage);

    // Inject mock Redis client directly
    (storage as any).client = mockRedisClient;
  });

  it('should build Redis options from nested runtime Redis config', () => {
    mockConfigService.get.mockImplementation((key: string, defaultVal?): unknown => {
      const values: Record<string, unknown> = {
        'redis.host': 'redis.example.com',
        'redis.port': 6380,
        'redis.password': 'runtime-secret',
        'redis.db': 4,
      };
      return values[key] ?? defaultVal;
    });

    expect((storage as any).getRedisOptions()).toEqual(
      expect.objectContaining({
        host: 'redis.example.com',
        port: 6380,
        password: 'runtime-secret',
        db: 4,
      }),
    );
  });

  // #764: Lua script (eval) makes INCR+PEXPIRE atomic — tests updated accordingly
  describe('increment — normal path (Lua eval)', () => {
    it('should return totalHits=1 with full TTL on first hit', async () => {
      // Lua returns [hits, pttlAfter]; on first hit, Lua sets PEXPIRE and returns ttlMs
      mockRedisClient.eval.mockResolvedValue([1, 60_000]);

      const result = await storage.increment('test-key', 60);

      expect(result.totalHits).toBe(1);
      expect(result.timeToExpire).toBe(60);
      expect(mockRedisClient.eval).toHaveBeenCalledWith(
        expect.any(String),
        1,
        'throttler:test-key',
        '60000',
      );
    });

    it('should accumulate hits on subsequent calls', async () => {
      // Lua returns [5, 45000] — 45s remaining, no TTL reset
      mockRedisClient.eval.mockResolvedValue([5, 45_000]);

      const result = await storage.increment('test-key', 60);

      expect(result.totalHits).toBe(5);
      expect(result.timeToExpire).toBe(45);
    });

    it('should reset TTL when pttl is negative (expired key)', async () => {
      // Lua resets PEXPIRE when pttl < 0, returns [1, ttlMs]
      mockRedisClient.eval.mockResolvedValue([1, 60_000]);

      const result = await storage.increment('test-key', 60);

      expect(result.totalHits).toBe(1);
      expect(result.timeToExpire).toBe(60);
    });
  });

  describe('increment — Redis failure fail-open', () => {
    it('should return totalHits=1 and allow request when Redis eval throws', async () => {
      mockRedisClient.eval.mockRejectedValue(new Error('Redis connection refused'));

      const result = await storage.increment('test-key', 60);

      // Fail-open: allow request
      expect(result.totalHits).toBe(1);
      expect(result.timeToExpire).toBe(60);
    });
  });
});

// ---------------------------------------------------------------------------
// CustomThrottlerGuard
// ---------------------------------------------------------------------------

describe('CustomThrottlerGuard', () => {
  let guard: CustomThrottlerGuard;

  const mockStorage = {
    increment: jest.fn().mockResolvedValue({ totalHits: 1, timeToExpire: 60 }),
  };

  const mockThrottlerOptions = [{ name: 'global', limit: 60, ttl: 60 }];

  const mockJwtService = {
    verify: jest.fn(),
  };

  beforeEach(async () => {
    jest.clearAllMocks();

    const module: TestingModule = await Test.createTestingModule({
      imports: [ThrottlerModule.forRoot(mockThrottlerOptions)],
      providers: [
        CustomThrottlerGuard,
        {
          provide: 'THROTTLER:MODULE_OPTIONS',
          useValue: { throttlers: mockThrottlerOptions, storage: mockStorage },
        },
        { provide: Reflector, useValue: { getAllAndOverride: jest.fn().mockReturnValue(false) } },
        { provide: JwtService, useValue: mockJwtService },
      ],
    })
      .overrideProvider('ThrottlerStorage')
      .useValue(mockStorage)
      .compile();

    guard = module.get<CustomThrottlerGuard>(CustomThrottlerGuard);
  });

  describe('getTracker — JWT-based user tracking (#750)', () => {
    it('should return user:userId when Bearer token is valid', async () => {
      mockJwtService.verify.mockReturnValue({ sub: 'user-abc-123' });

      const req = {
        headers: { authorization: 'Bearer valid.jwt.token' },
        ip: '10.0.0.1',
      };

      const tracker = await (guard as any).getTracker(req);
      expect(tracker).toBe('user:user-abc-123');
      expect(mockJwtService.verify).toHaveBeenCalledWith('valid.jwt.token');
    });

    it('should fall back to IP when Bearer token is invalid', async () => {
      mockJwtService.verify.mockImplementation(() => {
        throw new Error('Invalid token');
      });

      const req = {
        headers: {
          authorization: 'Bearer bad.token',
          'x-forwarded-for': '203.0.113.5',
        },
        ip: '10.0.0.1',
      };

      const tracker = await (guard as any).getTracker(req);
      expect(tracker).toBe('203.0.113.5');
    });

    it('should fall back to IP when no Bearer token is present', async () => {
      const req = {
        headers: { 'x-forwarded-for': '203.0.113.1, 10.0.0.1' },
        ip: '172.16.0.1',
      };

      const tracker = await (guard as any).getTracker(req);
      expect(tracker).toBe('203.0.113.1');
      expect(mockJwtService.verify).not.toHaveBeenCalled();
    });
  });

  describe('getTracker — IP extraction', () => {
    it('should extract first IP from X-Forwarded-For header', async () => {
      mockJwtService.verify.mockImplementation(() => {
        throw new Error('no token');
      });

      const req = {
        headers: { 'x-forwarded-for': '203.0.113.1, 10.0.0.1, 172.16.0.1' },
        ip: '172.16.0.1',
      };

      const ip = await (guard as any).getTracker(req);
      expect(ip).toBe('203.0.113.1');
    });

    it('should fall back to req.ip when X-Forwarded-For is absent', async () => {
      const req = {
        headers: {},
        ip: '10.0.0.5',
      };

      const ip = await (guard as any).getTracker(req);
      expect(ip).toBe('10.0.0.5');
    });

    it('should return "unknown" when both headers and req.ip are absent', async () => {
      const req = { headers: {} };

      const ip = await (guard as any).getTracker(req);
      expect(ip).toBe('unknown');
    });
  });

  describe('shouldSkip — WebSocket', () => {
    it('should skip throttling for WebSocket context', async () => {
      const wsContext = {
        getType: () => 'ws',
      } as unknown as ExecutionContext;

      const skip = await (guard as any).shouldSkip(wsContext);
      expect(skip).toBe(true);
    });

    it('should NOT skip throttling for unauthenticated HTTP context', async () => {
      // Guard calls switchToHttp().getRequest() for authenticated-user check
      const httpContext = {
        getType: () => 'http',
        switchToHttp: () => ({ getRequest: () => ({ headers: {} }) }),
      } as unknown as ExecutionContext;

      const skip = await (guard as any).shouldSkip(httpContext);
      expect(skip).toBe(false);
    });
  });
});
