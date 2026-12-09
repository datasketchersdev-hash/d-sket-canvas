import { Test, TestingModule } from '@nestjs/testing';
import { ExecutionContext, HttpException, HttpStatus } from '@nestjs/common';
import { getRepositoryToken } from '@nestjs/typeorm';
import { ConfigService } from '@nestjs/config';

import { AiUsageCapGuard } from '../guards/ai-usage-cap.guard';
import { RedisConfigService } from '../../../common/config/redis.config';
import { Subscription, SubscriptionStatus } from '../../../entities/subscription.entity';
import { User } from '../../../entities/user.entity';
import { UserAiKeyService } from '../services/user-ai-key.service';

/**
 * AiUsageCapGuard Unit Tests — BE-AI-403-001 재발 방지 (TEST-BE-001)
 *
 * 검증 시나리오:
 * 1. userId 없음 → true (JwtAuthGuard에 위임)
 * 2. createQueryBuilder + leftJoinAndSelect 경로로 plan 조회 정상
 * 3. subscription 없음(null) → free → Redis 카운터 (월 3회 허용)
 * 4. planType='enterprise' → 무제한 통과
 * 5. planType='pro', count < cap → 통과
 * 6. planType='pro', count > cap → 429 Too Many Requests
 * 7. admin bypass → 무제한 통과
 * 8. planType='free', count <= 3 → 통과 (월 3회 허용)
 * 9. planType='free', count > 3 → 429 Too Many Requests
 * 10. planType='free', report endpoint, count > 1 → 429
 */
describe('AiUsageCapGuard', () => {
  let guard: AiUsageCapGuard;
  let configService: jest.Mocked<ConfigService>;
  let redisConfigService: jest.Mocked<RedisConfigService>;
  let userRepository: { createQueryBuilder: jest.Mock };
  let subscriptionRepository: { createQueryBuilder: jest.Mock };
  let userAiKeyService: { hasKey: jest.Mock };

  // QueryBuilder mock for Subscription (createQueryBuilder chain)
  const buildQB = (result: Subscription | null) => {
    const qb = {
      leftJoinAndSelect: jest.fn().mockReturnThis(),
      where: jest.fn().mockReturnThis(),
      andWhere: jest.fn().mockReturnThis(),
      orderBy: jest.fn().mockReturnThis(),
      getOne: jest.fn().mockResolvedValue(result),
    };
    return qb;
  };

  // QueryBuilder mock for User lookup (admin bypass)
  const buildUserQB = (result: Partial<User> | null) => ({
    select: jest.fn().mockReturnThis(),
    where: jest.fn().mockReturnThis(),
    getOne: jest.fn().mockResolvedValue(result),
  });

  // Redis pipeline mock
  const buildRedisMock = (count: number, ttl): number => ({
    pipeline: jest.fn().mockReturnValue({
      incr: jest.fn().mockReturnThis(),
      ttl: jest.fn().mockReturnThis(),
      exec: jest.fn().mockResolvedValue([
        [null, count],
        [null, ttl],
      ]),
    }),
    expire: jest.fn().mockResolvedValue(1),
    decr: jest.fn().mockResolvedValue(count - 1),
  });

  // ExecutionContext mock
  const buildContext = (userId?: string, routePath = '/api/v1/ai/generate'): ExecutionContext =>
    ({
      switchToHttp: () => ({
        getRequest: () => ({
          user: userId ? { id: userId } : undefined,
          route: { path: routePath },
        }),
      }),
    }) as unknown as ExecutionContext;

  beforeEach(async () => {
    configService = {
      get: jest.fn((key: string, defaultVal?): unknown => {
        if (key === 'ADMIN_AI_BYPASS_EMAILS') return '';
        if (key === 'ai.proMonthlyCap') return 50;
        if (key === 'FREE_AI_MONTHLY_CAP') return 3;
        if (key === 'FREE_REPORT_MONTHLY_CAP') return 1;
        return defaultVal;
      }),
    } as unknown as jest.Mocked<ConfigService>;

    redisConfigService = {
      getClient: jest.fn(),
    } as unknown as jest.Mocked<RedisConfigService>;

    userRepository = { createQueryBuilder: jest.fn() };
    subscriptionRepository = { createQueryBuilder: jest.fn() };
    // BYOK: default → no keys (does not affect existing tests)
    userAiKeyService = { hasKey: jest.fn().mockResolvedValue(false) };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        AiUsageCapGuard,
        { provide: ConfigService, useValue: configService },
        { provide: RedisConfigService, useValue: redisConfigService },
        { provide: getRepositoryToken(User), useValue: userRepository },
        { provide: getRepositoryToken(Subscription), useValue: subscriptionRepository },
        { provide: UserAiKeyService, useValue: userAiKeyService },
      ],
    }).compile();

    guard = module.get<AiUsageCapGuard>(AiUsageCapGuard);
  });

  afterEach(() => {
    jest.resetAllMocks();
  });

  // -------------------------------------------------------------------------
  // 1. userId 없음 → JwtAuthGuard에 위임
  // -------------------------------------------------------------------------
  it('should return true when userId is not present (unauthenticated)', async () => {
    const ctx = buildContext(undefined);
    const result = await guard.canActivate(ctx);
    expect(result).toBe(true);
    expect(subscriptionRepository.createQueryBuilder).not.toHaveBeenCalled();
  });

  // -------------------------------------------------------------------------
  // 2. createQueryBuilder + leftJoinAndSelect 경로 정상 호출 검증
  //    BE-AI-403-001: TypeORM relations 대신 QueryBuilder 사용 확인
  // -------------------------------------------------------------------------
  it('should use createQueryBuilder + leftJoinAndSelect to fetch subscription plan', async () => {
    const mockSub = {
      id: 'sub-1',
      status: SubscriptionStatus.ACTIVE,
      plan: { type: 'enterprise' },
    } as Subscription;

    const qb = buildQB(mockSub);
    subscriptionRepository.createQueryBuilder.mockReturnValue(qb);

    await guard.canActivate(buildContext('user-1'));

    expect(subscriptionRepository.createQueryBuilder).toHaveBeenCalledWith('sub');
    expect(qb.leftJoinAndSelect).toHaveBeenCalledWith('sub.plan', 'plan');
    expect(qb.where).toHaveBeenCalledWith('sub.userId = :userId', { userId: 'user-1' });
    expect(qb.andWhere).toHaveBeenCalledWith('sub.status = :status', {
      status: SubscriptionStatus.ACTIVE,
    });
    expect(qb.getOne).toHaveBeenCalled();
  });

  // -------------------------------------------------------------------------
  // 3. subscription 없음(null) → free → Redis 카운터 (월 3회 허용)
  // -------------------------------------------------------------------------
  it('should return true for free plan when count is within monthly cap (3)', async () => {
    const qb = buildQB(null); // no subscription → planType = 'free'
    subscriptionRepository.createQueryBuilder.mockReturnValue(qb);

    const redisMock = buildRedisMock(1, 3024000);
    redisConfigService.getClient = jest.fn().mockReturnValue(redisMock);

    const result = await guard.canActivate(buildContext('user-free'));
    expect(result).toBe(true);
    expect(redisMock.pipeline).toHaveBeenCalled();
  });

  it('should return true for free plan (explicit) when count is within monthly cap', async () => {
    const mockSub = {
      id: 'sub-1',
      status: SubscriptionStatus.ACTIVE,
      plan: { type: 'free' },
    } as Subscription;
    const qb = buildQB(mockSub);
    subscriptionRepository.createQueryBuilder.mockReturnValue(qb);

    const redisMock = buildRedisMock(2, 3024000);
    redisConfigService.getClient = jest.fn().mockReturnValue(redisMock);

    const result = await guard.canActivate(buildContext('user-free-explicit'));
    expect(result).toBe(true);
  });

  it('should throw 429 for free plan when monthly cap (3) is exceeded', async () => {
    const qb = buildQB(null);
    subscriptionRepository.createQueryBuilder.mockReturnValue(qb);

    const redisMock = buildRedisMock(4, 3024000); // count=4 > cap=3
    redisConfigService.getClient = jest.fn().mockReturnValue(redisMock);

    await expect(guard.canActivate(buildContext('user-free-over'))).rejects.toThrow(HttpException);

    try {
      await guard.canActivate(buildContext('user-free-over2'));
    } catch (err) {
      const httpErr = err as HttpException;
      expect(httpErr.getStatus()).toBe(HttpStatus.TOO_MANY_REQUESTS);
    }

    expect(redisMock.decr).toHaveBeenCalled();
  });

  it('should throw 429 for free plan report endpoint when report cap (1) is exceeded', async () => {
    const qb = buildQB(null);
    subscriptionRepository.createQueryBuilder.mockReturnValue(qb);

    const redisMock = buildRedisMock(2, 3024000); // count=2 > report cap=1
    redisConfigService.getClient = jest.fn().mockReturnValue(redisMock);

    await expect(
      guard.canActivate(buildContext('user-free-report', '/api/v1/ai/canvas/:id/report')),
    ).rejects.toThrow(HttpException);

    expect(redisMock.decr).toHaveBeenCalled();
  });

  // -------------------------------------------------------------------------
  // 4. planType='enterprise' → 무제한 통과
  // -------------------------------------------------------------------------
  it('should return true for enterprise plan without Redis check', async () => {
    const mockSub = {
      id: 'sub-1',
      status: SubscriptionStatus.ACTIVE,
      plan: { type: 'enterprise' },
    } as Subscription;
    const qb = buildQB(mockSub);
    subscriptionRepository.createQueryBuilder.mockReturnValue(qb);

    const result = await guard.canActivate(buildContext('user-enterprise'));

    expect(result).toBe(true);
    expect(redisConfigService.getClient).not.toHaveBeenCalled();
  });

  // -------------------------------------------------------------------------
  // 5. planType='pro', count < cap → 통과
  // -------------------------------------------------------------------------
  it('should return true for pro plan when usage count is below cap', async () => {
    const mockSub = {
      id: 'sub-1',
      status: SubscriptionStatus.ACTIVE,
      plan: { type: 'pro' },
    } as Subscription;
    const qb = buildQB(mockSub);
    subscriptionRepository.createQueryBuilder.mockReturnValue(qb);

    const redisMock = buildRedisMock(5, 3024000); // count=5, ttl already set
    redisConfigService.getClient = jest.fn().mockReturnValue(redisMock);

    const result = await guard.canActivate(buildContext('user-pro'));

    expect(result).toBe(true);
    expect(redisMock.pipeline).toHaveBeenCalled();
  });

  // -------------------------------------------------------------------------
  // 6. planType='pro', count > cap → 429 Too Many Requests
  // -------------------------------------------------------------------------
  it('should throw 429 for pro plan when monthly cap is exceeded', async () => {
    const mockSub = {
      id: 'sub-1',
      status: SubscriptionStatus.ACTIVE,
      plan: { type: 'pro' },
    } as Subscription;
    const qb = buildQB(mockSub);
    subscriptionRepository.createQueryBuilder.mockReturnValue(qb);

    // count=51 > cap=50
    const redisMock = buildRedisMock(51, 3024000);
    redisConfigService.getClient = jest.fn().mockReturnValue(redisMock);

    await expect(guard.canActivate(buildContext('user-pro-over'))).rejects.toThrow(HttpException);

    try {
      await guard.canActivate(buildContext('user-pro-over2'));
    } catch (err) {
      const httpErr = err as HttpException;
      expect(httpErr.getStatus()).toBe(HttpStatus.TOO_MANY_REQUESTS);
      const body = httpErr.getResponse() as Record<string, unknown>;
      expect(body.statusCode).toBe(429);
      expect(body.errorCode).toBe('AI_MONTHLY_CAP_EXCEEDED');
    }

    // Rollback: decr should be called to undo the increment
    expect(redisMock.decr).toHaveBeenCalled();
  });

  it('should rollback Redis counter on cap exceeded', async () => {
    const mockSub = {
      id: 'sub-1',
      status: SubscriptionStatus.ACTIVE,
      plan: { type: 'pro' },
    } as Subscription;
    const qb = buildQB(mockSub);
    subscriptionRepository.createQueryBuilder.mockReturnValue(qb);

    const redisMock = buildRedisMock(51, 3024000);
    redisConfigService.getClient = jest.fn().mockReturnValue(redisMock);

    try {
      await guard.canActivate(buildContext('user-pro-rollback'));
    } catch {
      // expected
    }

    expect(redisMock.decr).toHaveBeenCalledTimes(1);
  });

  // -------------------------------------------------------------------------
  // 7. Admin bypass → 무제한 통과
  // -------------------------------------------------------------------------
  it('should bypass cap for admin bypass email', async () => {
    const qb = buildQB(null); // no active subscription
    subscriptionRepository.createQueryBuilder.mockReturnValue(qb);

    configService.get = jest.fn((key: string, defaultVal?): unknown => {
      if (key === 'ADMIN_AI_BYPASS_EMAILS') return 'admin@example.com';
      if (key === 'ai.proMonthlyCap') return 50;
      return defaultVal;
    }) as jest.Mock;

    userRepository.createQueryBuilder = jest
      .fn()
      .mockReturnValue(buildUserQB({ id: 'user-admin', email: 'admin@example.com' }));

    const ctx = buildContext('user-admin');
    const result = await guard.canActivate(ctx);

    expect(result).toBe(true);
    expect(redisConfigService.getClient).not.toHaveBeenCalled();
  });

  it('should NOT bypass for non-admin email — free plan goes through Redis counter instead', async () => {
    const qb = buildQB(null); // no active subscription → free
    subscriptionRepository.createQueryBuilder.mockReturnValue(qb);

    configService.get = jest.fn((key: string, defaultVal?): unknown => {
      if (key === 'ADMIN_AI_BYPASS_EMAILS') return 'admin@example.com';
      if (key === 'ai.proMonthlyCap') return 50;
      if (key === 'FREE_AI_MONTHLY_CAP') return 3;
      if (key === 'FREE_REPORT_MONTHLY_CAP') return 1;
      return defaultVal;
    }) as jest.Mock;

    userRepository.createQueryBuilder = jest
      .fn()
      .mockReturnValue(buildUserQB({ id: 'user-regular', email: 'regular@example.com' }));

    // Non-admin free user → Redis counter (within cap → passes)
    const redisMock = buildRedisMock(1, 3024000);
    redisConfigService.getClient = jest.fn().mockReturnValue(redisMock);

    const result = await guard.canActivate(buildContext('user-regular'));
    expect(result).toBe(true);
    expect(redisMock.pipeline).toHaveBeenCalled();
  });

  // -------------------------------------------------------------------------
  // BYOK 면제 테스트
  // -------------------------------------------------------------------------
  it('should bypass cap for BYOK user (has own API key)', async () => {
    const qb = buildQB(null); // no active subscription → would normally be 'free'
    subscriptionRepository.createQueryBuilder.mockReturnValue(qb);

    // BYOK: user has own key → bypass
    userAiKeyService.hasKey.mockResolvedValue(true);

    const result = await guard.canActivate(buildContext('user-byok'));

    expect(result).toBe(true);
    // BYOK bypass should not hit Redis at all
    expect(redisConfigService.getClient).not.toHaveBeenCalled();
  });

  it('should NOT bypass for user without BYOK key — free plan uses Redis counter (no 403)', async () => {
    const qb = buildQB(null); // no subscription → free
    subscriptionRepository.createQueryBuilder.mockReturnValue(qb);
    userAiKeyService.hasKey.mockResolvedValue(false); // no BYOK key

    // Free plan without BYOK → Redis counter (within cap → passes)
    const redisMock = buildRedisMock(1, 3024000);
    redisConfigService.getClient = jest.fn().mockReturnValue(redisMock);

    const result = await guard.canActivate(buildContext('user-no-byok'));
    expect(result).toBe(true);
    expect(redisMock.pipeline).toHaveBeenCalled();
  });

  it('should call hasKey with userId for BYOK check', async () => {
    const qb = buildQB(null);
    subscriptionRepository.createQueryBuilder.mockReturnValue(qb);
    userAiKeyService.hasKey.mockResolvedValue(true);

    await guard.canActivate(buildContext('user-byok-check'));

    expect(userAiKeyService.hasKey).toHaveBeenCalledWith('user-byok-check');
  });

  // -------------------------------------------------------------------------
  // 8. TTL 신규 설정 (첫 번째 사용)
  // -------------------------------------------------------------------------
  it('should set Redis TTL on first use (ttl === -1)', async () => {
    const mockSub = {
      id: 'sub-1',
      status: SubscriptionStatus.ACTIVE,
      plan: { type: 'pro' },
    } as Subscription;
    const qb = buildQB(mockSub);
    subscriptionRepository.createQueryBuilder.mockReturnValue(qb);

    const redisMock = buildRedisMock(1, -1); // ttl=-1 means first use
    redisConfigService.getClient = jest.fn().mockReturnValue(redisMock);

    await guard.canActivate(buildContext('user-pro-first'));

    expect(redisMock.expire).toHaveBeenCalledWith(
      expect.stringContaining('ai:usage:user-pro-first'),
      expect.any(Number),
    );
  });
});
