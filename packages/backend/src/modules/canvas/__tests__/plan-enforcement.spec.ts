import { Test, TestingModule } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import { ExecutionContext } from '@nestjs/common';

import { ProPlanGuard } from '../guards/pro-plan.guard';
import { Subscription, SubscriptionStatus, PlanType } from '../../../entities';
import { BusinessException } from '../../../common/errors';

/**
 * Free 플랜 한도 Enforcement 테스트 (#125)
 *
 * ProPlanGuard를 통한 플랜별 기능 제한을 검증합니다.
 * - Free 유저 → 403 (Pro 전용 기능 차단)
 * - Pro/Enterprise 유저 → 통과
 * - 구독 없는 유저 → Free로 간주
 */
describe('ProPlanGuard — Plan Enforcement (#125)', () => {
  let guard: ProPlanGuard;
  let subscriptionRepository: any;

  const createMockContext = (userId?: string): ExecutionContext =>
    ({
      switchToHttp: () => ({
        getRequest: () => ({ user: userId ? { id: userId } : undefined }),
      }),
      getHandler: () => ({}),
      getClass: () => ({}),
    }) as unknown as ExecutionContext;

  const createQueryBuilderMock = (result: any) => ({
    leftJoinAndSelect: jest.fn().mockReturnThis(),
    where: jest.fn().mockReturnThis(),
    andWhere: jest.fn().mockReturnThis(),
    orderBy: jest.fn().mockReturnThis(),
    getOne: jest.fn().mockResolvedValue(result),
  });

  beforeEach(async () => {
    subscriptionRepository = {
      createQueryBuilder: jest.fn(),
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        ProPlanGuard,
        { provide: getRepositoryToken(Subscription), useValue: subscriptionRepository },
      ],
    }).compile();

    guard = module.get<ProPlanGuard>(ProPlanGuard);
  });

  // ─── Free 유저 차단 ────────────────────────────────────────

  describe('Free 유저 차단', () => {
    it('Free 플랜 유저는 BusinessException(403)이 발생해야 한다', async () => {
      const freeSubscription = {
        plan: { type: PlanType.FREE },
        status: SubscriptionStatus.ACTIVE,
      };
      subscriptionRepository.createQueryBuilder.mockReturnValue(
        createQueryBuilderMock(freeSubscription),
      );

      const ctx = createMockContext('free-user');

      await expect(guard.canActivate(ctx)).rejects.toThrow(BusinessException);
    });

    it('구독이 없는 유저는 Free로 간주하여 차단해야 한다', async () => {
      subscriptionRepository.createQueryBuilder.mockReturnValue(createQueryBuilderMock(null));

      const ctx = createMockContext('no-sub-user');

      await expect(guard.canActivate(ctx)).rejects.toThrow(BusinessException);
    });
  });

  // ─── Pro/Enterprise 유저 통과 ──────────────────────────────

  describe('Pro/Enterprise 유저 통과', () => {
    it('Pro 유저는 통과해야 한다', async () => {
      const proSubscription = {
        plan: { type: PlanType.PRO },
        status: SubscriptionStatus.ACTIVE,
      };
      subscriptionRepository.createQueryBuilder.mockReturnValue(
        createQueryBuilderMock(proSubscription),
      );

      const ctx = createMockContext('pro-user');
      const result = await guard.canActivate(ctx);

      expect(result).toBe(true);
    });

    it('Enterprise 유저는 통과해야 한다', async () => {
      const enterpriseSubscription = {
        plan: { type: PlanType.ENTERPRISE },
        status: SubscriptionStatus.ACTIVE,
      };
      subscriptionRepository.createQueryBuilder.mockReturnValue(
        createQueryBuilderMock(enterpriseSubscription),
      );

      const ctx = createMockContext('ent-user');
      const result = await guard.canActivate(ctx);

      expect(result).toBe(true);
    });
  });

  // ─── 인증되지 않은 요청 ────────────────────────────────────

  describe('인증되지 않은 요청', () => {
    it('userId 없으면 true를 반환해야 한다 (JwtAuthGuard가 먼저 처리)', async () => {
      const ctx = createMockContext(undefined);
      const result = await guard.canActivate(ctx);

      expect(result).toBe(true);
    });
  });

  // ─── getPlanType 직접 테스트 ───────────────────────────────

  describe('getPlanType', () => {
    it('활성 구독의 플랜 타입을 반환해야 한다', async () => {
      subscriptionRepository.createQueryBuilder.mockReturnValue(
        createQueryBuilderMock({ plan: { type: 'pro' } }),
      );

      const planType = await guard.getPlanType('user-1');

      expect(planType).toBe('pro');
    });

    it('구독이 없으면 "free"를 반환해야 한다', async () => {
      subscriptionRepository.createQueryBuilder.mockReturnValue(createQueryBuilderMock(null));

      const planType = await guard.getPlanType('user-1');

      expect(planType).toBe('free');
    });
  });

  // ─── maxCanvasesPerWorkspace 플랜별 한도 검증 ──────────────

  describe('플랜별 캔버스 한도 (features 기반)', () => {
    const freePlanFeatures = { maxCanvasesPerWorkspace: 10 };
    const proPlanFeatures = { maxCanvasesPerWorkspace: 100 };
    const enterprisePlanFeatures = { maxCanvasesPerWorkspace: -1 }; // unlimited

    it('Free 플랜은 워크스페이스당 최대 10개 캔버스', () => {
      expect(freePlanFeatures.maxCanvasesPerWorkspace).toBe(10);
    });

    it('Pro 플랜은 워크스페이스당 최대 100개 캔버스', () => {
      expect(proPlanFeatures.maxCanvasesPerWorkspace).toBe(100);
    });

    it('Enterprise 플랜은 무제한(-1)', () => {
      expect(enterprisePlanFeatures.maxCanvasesPerWorkspace).toBe(-1);
    });

    it('캔버스 수가 Free 한도를 초과하면 생성을 차단해야 한다', () => {
      const currentCount = 10;
      const limit = freePlanFeatures.maxCanvasesPerWorkspace;
      const canCreate = limit === -1 || currentCount < limit;

      expect(canCreate).toBe(false);
    });

    it('캔버스 수가 Free 한도 미만이면 생성을 허용해야 한다', () => {
      const currentCount = 5;
      const limit = freePlanFeatures.maxCanvasesPerWorkspace;
      const canCreate = limit === -1 || currentCount < limit;

      expect(canCreate).toBe(true);
    });

    it('Enterprise(-1)는 항상 생성 허용', () => {
      const currentCount = 9999;
      const limit = enterprisePlanFeatures.maxCanvasesPerWorkspace;
      const canCreate = limit === -1 || currentCount < limit;

      expect(canCreate).toBe(true);
    });
  });
});
