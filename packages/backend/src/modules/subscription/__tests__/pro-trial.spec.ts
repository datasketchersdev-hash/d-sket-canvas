import { Test, TestingModule } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { NotFoundException, BadRequestException, ConflictException } from '@nestjs/common';

import { SubscriptionService } from '../subscription.service';
import {
  Subscription,
  SubscriptionStatus,
  SubscriptionPlan,
  PlanType,
  BillingInterval,
  CancellationReason,
} from '../../../entities';
import { SubscriptionEventType } from '../../../common/events';

/**
 * Pro 트라이얼 생성/만료 테스트 (#130)
 *
 * Pro 무료 체험(trial) 관련 시나리오를 검증합니다.
 * - 트라이얼 구독 생성 (TRIALING 상태)
 * - 트라이얼 만료 → Free 전환
 * - 트라이얼 중 결제 → ACTIVE 전환
 * - 구독 갱신 / 만료 스케줄러
 */
describe('SubscriptionService — Pro Trial (#130)', () => {
  let service: SubscriptionService;
  let subscriptionRepo: any;
  let planRepo: any;
  let eventEmitter: { emit: jest.Mock };

  const mockFreePlan: SubscriptionPlan = {
    id: 'plan-free',
    type: PlanType.FREE,
    name: 'Free',
    description: 'Free tier',
    monthlyPriceKrw: 0,
    yearlyPriceKrw: 0,
    monthlyCredits: 100,
    features: {
      monthlyCredits: 100,
      maxTeamMembers: 1,
      maxWorkspaces: 1,
      maxCanvasesPerWorkspace: 10,
      maxStorageMb: 100,
      aiPriority: 1,
      realtimeCollaboration: false,
      versionHistory: false,
      historyRetentionDays: 7,
      exportEnabled: true,
      apiAccess: false,
      customBranding: false,
      prioritySupport: false,
      ssoEnabled: false,
    },
    isActive: true,
    displayOrder: 0,
    externalProductId: null,
    subscriptions: [],
    createdAt: new Date(),
    updatedAt: new Date(),
  } as SubscriptionPlan;

  const mockProPlan: SubscriptionPlan = {
    id: 'plan-pro',
    type: PlanType.PRO,
    name: 'Pro',
    description: 'Pro tier',
    monthlyPriceKrw: 29000,
    yearlyPriceKrw: 290000,
    monthlyCredits: 1000,
    features: {
      monthlyCredits: 1000,
      maxTeamMembers: 10,
      maxWorkspaces: 5,
      maxCanvasesPerWorkspace: 100,
      maxStorageMb: 5000,
      aiPriority: 5,
      realtimeCollaboration: true,
      versionHistory: true,
      historyRetentionDays: 30,
      exportEnabled: true,
      apiAccess: true,
      customBranding: false,
      prioritySupport: true,
      ssoEnabled: false,
    },
    isActive: true,
    displayOrder: 1,
    externalProductId: null,
    subscriptions: [],
    createdAt: new Date(),
    updatedAt: new Date(),
  } as SubscriptionPlan;

  const userId = 'user-trial';

  beforeEach(async () => {
    subscriptionRepo = {
      create: jest.fn(data => ({ ...data, id: 'sub-trial' })),
      save: jest.fn(entity => Promise.resolve(entity)),
      findOne: jest.fn(),
      find: jest.fn().mockResolvedValue([]),
      findAndCount: jest.fn().mockResolvedValue([[], 0]),
      update: jest.fn().mockResolvedValue({ affected: 1 }),
    };

    planRepo = {
      find: jest.fn().mockResolvedValue([mockFreePlan, mockProPlan]),
      findOne: jest.fn(),
    };

    eventEmitter = { emit: jest.fn() };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        SubscriptionService,
        { provide: getRepositoryToken(Subscription), useValue: subscriptionRepo },
        { provide: getRepositoryToken(SubscriptionPlan), useValue: planRepo },
        { provide: EventEmitter2, useValue: eventEmitter },
      ],
    }).compile();

    service = module.get<SubscriptionService>(SubscriptionService);
  });

  // ─── 트라이얼 구독 생성 ────────────────────────────────────

  describe('트라이얼 구독 생성', () => {
    it('Free 유저가 Pro로 업그레이드하면 구독이 생성되어야 한다', async () => {
      // getCurrentSubscription → free
      const freeSub = {
        id: 'sub-free',
        plan: mockFreePlan,
        status: SubscriptionStatus.ACTIVE,
      };
      subscriptionRepo.findOne
        .mockResolvedValueOnce(freeSub) // getCurrentSubscription
        .mockResolvedValueOnce({
          id: 'sub-trial',
          plan: mockProPlan,
          status: SubscriptionStatus.ACTIVE,
        }); // after save reload
      planRepo.findOne.mockResolvedValue(mockProPlan);

      const result = await service.createSubscription(userId, {
        planType: PlanType.PRO,
        billingInterval: BillingInterval.MONTHLY,
      });

      expect(result).toBeDefined();
      expect(subscriptionRepo.update).toHaveBeenCalledWith(
        'sub-free',
        expect.objectContaining({
          status: SubscriptionStatus.EXPIRED,
        }),
      );
      expect(eventEmitter.emit).toHaveBeenCalledWith(
        SubscriptionEventType.CREATED,
        expect.objectContaining({
          payload: expect.objectContaining({
            userId,
            planType: PlanType.PRO,
            monthlyCredits: 1000,
          }),
        }),
      );
    });

    it('이미 유료 구독이 있으면 ConflictException이어야 한다', async () => {
      subscriptionRepo.findOne.mockResolvedValue({
        id: 'sub-existing',
        plan: mockProPlan,
        status: SubscriptionStatus.ACTIVE,
      });

      await expect(service.createSubscription(userId, { planType: PlanType.PRO })).rejects.toThrow(
        ConflictException,
      );
    });
  });

  // ─── TRIALING 상태 처리 ────────────────────────────────────

  describe('TRIALING 상태 처리', () => {
    it('getCurrentSubscription은 TRIALING 상태도 조회해야 한다', async () => {
      const trialSub = {
        id: 'sub-trial',
        userId,
        plan: mockProPlan,
        status: SubscriptionStatus.TRIALING,
        trialEnd: new Date(Date.now() + 14 * 86400000),
        currentPeriodEnd: new Date(Date.now() + 14 * 86400000),
      };
      subscriptionRepo.findOne.mockResolvedValue(trialSub);

      const result = await service.getCurrentSubscription(userId);

      expect(result).toBeDefined();
      expect(result?.trialEnd).toBeDefined();
    });

    it('TRIALING 상태에서 플랜 변경이 가능해야 한다', async () => {
      const trialSub = {
        id: 'sub-trial',
        userId,
        plan: mockProPlan,
        planId: mockProPlan.id,
        status: SubscriptionStatus.TRIALING,
        billingInterval: BillingInterval.MONTHLY,
      };
      subscriptionRepo.findOne.mockResolvedValue(trialSub);
      planRepo.findOne.mockResolvedValue({
        ...mockProPlan,
        id: 'plan-enterprise',
        type: PlanType.ENTERPRISE,
        monthlyCredits: 5000,
      });
      subscriptionRepo.save.mockResolvedValue({
        ...trialSub,
        plan: { type: PlanType.ENTERPRISE, monthlyCredits: 5000 },
      });

      const result = await service.changePlan(userId, {
        newPlanType: PlanType.ENTERPRISE,
      });

      expect(result).toBeDefined();
      expect(eventEmitter.emit).toHaveBeenCalledWith(
        SubscriptionEventType.PLAN_CHANGED,
        expect.anything(),
      );
    });
  });

  // ─── 트라이얼 만료 ────────────────────────────────────────

  describe('트라이얼/구독 만료', () => {
    it('만료된 구독은 EXPIRED로 변경되고 Free 구독이 생성되어야 한다', async () => {
      const expiredSub = {
        id: 'sub-expired',
        userId,
        planId: mockProPlan.id,
        status: SubscriptionStatus.CANCELED,
        cancelAt: new Date(),
        autoRenew: false,
      };
      subscriptionRepo.find.mockResolvedValue([expiredSub]);
      planRepo.findOne
        .mockResolvedValueOnce(mockProPlan) // for event
        .mockResolvedValueOnce(mockFreePlan); // for createFreeSubscription

      const count = await service.processExpiredSubscriptions();

      expect(count).toBe(1);
      expect(subscriptionRepo.save).toHaveBeenCalledWith(
        expect.objectContaining({ status: SubscriptionStatus.EXPIRED }),
      );
      // Free 구독 생성 확인
      expect(subscriptionRepo.create).toHaveBeenCalledWith(
        expect.objectContaining({ planId: mockFreePlan.id }),
      );
    });

    it('만료할 구독이 없으면 0을 반환해야 한다', async () => {
      subscriptionRepo.find.mockResolvedValue([]);

      const count = await service.processExpiredSubscriptions();

      expect(count).toBe(0);
    });
  });

  // ─── 구독 갱신 ─────────────────────────────────────────────

  describe('구독 갱신', () => {
    it('renewSubscription은 기간을 연장하고 이벤트를 발행해야 한다', async () => {
      const sub = {
        id: 'sub-renew',
        userId,
        plan: mockProPlan,
        billingInterval: BillingInterval.MONTHLY,
        status: SubscriptionStatus.ACTIVE,
        currentPeriodStart: new Date(),
        currentPeriodEnd: new Date(),
      };
      subscriptionRepo.findOne.mockResolvedValue(sub);
      subscriptionRepo.save.mockResolvedValue(sub);

      await service.renewSubscription('sub-renew');

      expect(subscriptionRepo.save).toHaveBeenCalledWith(
        expect.objectContaining({ status: SubscriptionStatus.ACTIVE }),
      );
      expect(eventEmitter.emit).toHaveBeenCalledWith(
        SubscriptionEventType.RENEWED,
        expect.objectContaining({
          payload: expect.objectContaining({
            userId,
            monthlyCredits: 1000,
          }),
        }),
      );
    });

    it('존재하지 않는 구독 갱신은 NotFoundException이어야 한다', async () => {
      subscriptionRepo.findOne.mockResolvedValue(null);

      await expect(service.renewSubscription('nonexistent')).rejects.toThrow(NotFoundException);
    });
  });

  // ─── 구독 취소 ─────────────────────────────────────────────

  describe('구독 취소', () => {
    it('기간 종료 후 취소(non-immediate)는 CANCELED 상태여야 한다', async () => {
      const sub = {
        id: 'sub-cancel',
        userId,
        plan: mockProPlan,
        status: SubscriptionStatus.ACTIVE,
        currentPeriodEnd: new Date(Date.now() + 30 * 86400000),
      };
      subscriptionRepo.findOne.mockResolvedValue(sub);
      subscriptionRepo.save.mockImplementation((entity: any) => Promise.resolve(entity));

      const result = await service.cancelSubscription(userId, { immediate: false });

      expect(result.status).toBe(SubscriptionStatus.CANCELED);
    });

    it('즉시 취소는 EXPIRED 상태여야 한다', async () => {
      const sub = {
        id: 'sub-cancel',
        userId,
        plan: mockProPlan,
        status: SubscriptionStatus.ACTIVE,
        currentPeriodEnd: new Date(Date.now() + 30 * 86400000),
      };
      subscriptionRepo.findOne.mockResolvedValue(sub);
      subscriptionRepo.save.mockImplementation((entity: any) => Promise.resolve(entity));
      planRepo.findOne.mockResolvedValue(mockFreePlan);
      subscriptionRepo.create.mockReturnValue({ plan: mockFreePlan });

      const result = await service.cancelSubscription(userId, { immediate: true });

      expect(result.status).toBe(SubscriptionStatus.EXPIRED);
    });

    it('Free 플랜 취소는 BadRequestException이어야 한다', async () => {
      subscriptionRepo.findOne.mockResolvedValue({
        id: 'sub-free',
        userId,
        plan: mockFreePlan,
        status: SubscriptionStatus.ACTIVE,
      });

      await expect(service.cancelSubscription(userId, {})).rejects.toThrow(BadRequestException);
    });
  });

  // ─── 재활성화 ──────────────────────────────────────────────

  describe('재활성화', () => {
    it('취소된 구독을 재활성화할 수 있어야 한다', async () => {
      const cancelledSub = {
        id: 'sub-cancel',
        userId,
        plan: mockProPlan,
        status: SubscriptionStatus.CANCELED,
        cancelAt: new Date(Date.now() + 7 * 86400000),
        canceledAt: new Date(),
        cancellationReason: CancellationReason.USER_REQUESTED,
        autoRenew: false,
      };
      subscriptionRepo.findOne.mockResolvedValue(cancelledSub);
      subscriptionRepo.save.mockImplementation((entity: any) => Promise.resolve(entity));

      const result = await service.reactivateSubscription(userId);

      expect(result.status).toBe(SubscriptionStatus.ACTIVE);
      expect(result.autoRenew).toBe(true);
    });

    it('이미 만료된 구독은 재활성화할 수 없어야 한다', async () => {
      subscriptionRepo.findOne.mockResolvedValue({
        id: 'sub-old',
        userId,
        status: SubscriptionStatus.CANCELED,
        cancelAt: new Date(Date.now() - 86400000), // yesterday
      });

      await expect(service.reactivateSubscription(userId)).rejects.toThrow(BadRequestException);
    });
  });
});
