import { Test, TestingModule } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import { Repository, In, DataSource } from 'typeorm';
import {
  NotFoundException,
  BadRequestException,
  ConflictException,
  InternalServerErrorException,
} from '@nestjs/common';

import { SubscriptionService } from './subscription.service';
import { CreditService } from '../credit/credit.service';
import { EventEmitter2 } from '@nestjs/event-emitter';
import {
  Subscription,
  SubscriptionStatus,
  SubscriptionPlan,
  PlanType,
  BillingInterval,
} from '../../entities';
import { SubscriptionEventType } from '../../common/events';

describe('SubscriptionService', () => {
  let service: SubscriptionService;
  let subscriptionRepository: jest.Mocked<Repository<Subscription>> & {
    createEntity: jest.Mock;
    findExpiredOrExpiring: jest.Mock;
    findExpiredTrials: jest.Mock;
  };
  let planRepository: jest.Mocked<Repository<SubscriptionPlan>>;
  let creditService: jest.Mocked<CreditService>;
  let eventEmitter: any;
  let dataSource: jest.Mocked<DataSource>;
  let mockManager: { query: jest.Mock; update: jest.Mock; getRepository: jest.Mock };
  let mockQueryGetOne: jest.Mock;
  let mockQueryGetMany: jest.Mock;

  const mockUserId = 'user-123';
  const mockSubscriptionId = 'subscription-123';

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
    description: 'Professional tier',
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

  const mockEnterprisePlan: SubscriptionPlan = {
    id: 'plan-enterprise',
    type: PlanType.ENTERPRISE,
    name: 'Enterprise',
    description: 'Enterprise tier',
    monthlyPriceKrw: 99000,
    yearlyPriceKrw: 990000,
    monthlyCredits: 5000,
    features: {
      monthlyCredits: 5000,
      maxTeamMembers: -1,
      maxWorkspaces: -1,
      maxCanvasesPerWorkspace: -1,
      maxStorageMb: 50000,
      aiPriority: 10,
      realtimeCollaboration: true,
      versionHistory: true,
      historyRetentionDays: 365,
      exportEnabled: true,
      apiAccess: true,
      customBranding: true,
      prioritySupport: true,
      ssoEnabled: true,
    },
    isActive: true,
    displayOrder: 2,
    externalProductId: null,
    subscriptions: [],
    createdAt: new Date(),
    updatedAt: new Date(),
  } as SubscriptionPlan;

  const mockSubscription: Subscription = {
    id: mockSubscriptionId,
    userId: mockUserId,
    planId: mockProPlan.id,
    plan: mockProPlan,
    status: SubscriptionStatus.ACTIVE,
    billingInterval: BillingInterval.MONTHLY,
    currentPeriodStart: new Date(),
    currentPeriodEnd: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000),
    autoRenew: true,
    trialEnd: null,
    canceledAt: null,
    cancelAt: null,
    cancellationReason: null,
    metadata: null,
    createdAt: new Date(),
    updatedAt: new Date(),
  } as Subscription;

  beforeEach(async () => {
    const mockSubscriptionRepo = {
      createEntity: jest.fn(),
      create: jest.fn(),
      save: jest.fn(),
      findOne: jest.fn(),
      findExpiredOrExpiring: jest.fn(),
      findExpiredTrials: jest.fn(),
      findAndCount: jest.fn(),
      find: jest.fn(),
      update: jest.fn(),
    };
    mockSubscriptionRepo.createEntity = jest.fn(data => mockSubscriptionRepo.create(data));

    mockQueryGetOne = jest.fn(async () => mockSubscriptionRepo.findOne());
    mockQueryGetMany = jest.fn(async () => {
      const found = await mockSubscriptionRepo.findOne();
      return found ? [found] : [];
    });

    const mockQueryBuilder = {
      leftJoinAndSelect: jest.fn().mockReturnThis(),
      where: jest.fn().mockReturnThis(),
      andWhere: jest.fn().mockReturnThis(),
      orderBy: jest.fn().mockReturnThis(),
      getOne: mockQueryGetOne,
      getMany: mockQueryGetMany,
    };

    mockManager = {
      query: jest.fn().mockResolvedValue(undefined),
      update: mockSubscriptionRepo.update,
      getRepository: jest.fn().mockReturnValue({
        createQueryBuilder: jest.fn(() => mockQueryBuilder),
        create: mockSubscriptionRepo.create,
        save: mockSubscriptionRepo.save,
      }),
    };

    const mockDataSource = {
      transaction: jest.fn(async callback => callback(mockManager)),
    };

    const mockPlanRepo = {
      find: jest.fn(),
      findOne: jest.fn(),
    };

    const mockCreditService = {
      addCredits: jest.fn(),
      deductCredits: jest.fn(),
      getBalance: jest.fn(),
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        SubscriptionService,
        { provide: getRepositoryToken(Subscription), useValue: mockSubscriptionRepo },
        { provide: getRepositoryToken(SubscriptionPlan), useValue: mockPlanRepo },
        { provide: CreditService, useValue: mockCreditService },
        { provide: EventEmitter2, useValue: { emit: jest.fn(), emitAsync: jest.fn() } },
        { provide: DataSource, useValue: mockDataSource },
      ],
    }).compile();

    service = module.get<SubscriptionService>(SubscriptionService);
    subscriptionRepository = module.get(getRepositoryToken(Subscription));
    planRepository = module.get(getRepositoryToken(SubscriptionPlan));
    creditService = module.get(CreditService);
    eventEmitter = module.get(EventEmitter2);
    dataSource = module.get(DataSource);
  });

  describe('getPlans', () => {
    it('should return all active plans ordered by displayOrder', async () => {
      planRepository.find.mockResolvedValue([mockFreePlan, mockProPlan, mockEnterprisePlan]);

      const result = await service.getPlans();

      expect(result).toHaveLength(3);
      expect(planRepository.find).toHaveBeenCalledWith({
        where: { isActive: true },
        order: { displayOrder: 'ASC' },
      });
    });
  });

  describe('getPlanByType', () => {
    it('should return plan by type', async () => {
      planRepository.findOne.mockResolvedValue(mockProPlan);

      const result = await service.getPlanByType(PlanType.PRO);

      expect(result).toEqual(mockProPlan);
    });

    it('should throw NotFoundException when plan not found', async () => {
      planRepository.findOne.mockResolvedValue(null);

      await expect(service.getPlanByType(PlanType.PRO)).rejects.toThrow(NotFoundException);
    });
  });

  describe('getCurrentSubscription', () => {
    it('should return current active subscription', async () => {
      subscriptionRepository.findOne.mockResolvedValue(mockSubscription);

      const result = await service.getCurrentSubscription(mockUserId);

      expect(result).toBeDefined();
      expect(result?.id).toBe(mockSubscriptionId);
      expect(subscriptionRepository.findOne).toHaveBeenCalledWith({
        where: {
          userId: mockUserId,
          status: In([
            SubscriptionStatus.ACTIVE,
            SubscriptionStatus.TRIALING,
            SubscriptionStatus.PAST_DUE,
          ]),
        },
        relations: ['plan'],
        order: { createdAt: 'DESC' },
      });
    });

    it('should return null when no active subscription', async () => {
      subscriptionRepository.findOne.mockResolvedValue(null);

      const result = await service.getCurrentSubscription(mockUserId);

      expect(result).toBeNull();
    });
  });

  describe('getSubscriptionWithUsage', () => {
    it('should return subscription with usage stats', async () => {
      subscriptionRepository.findOne.mockResolvedValue(mockSubscription);
      creditService.getBalance.mockResolvedValue(500);

      const result = await service.getSubscriptionWithUsage(mockUserId);

      expect(result).toBeDefined();
      // Credits are now fetched from CreditService on frontend; service returns 0
      expect(result?.creditsUsed).toBe(0);
      expect(result?.creditsRemaining).toBe(0);
      expect(result?.monthlyLimit).toBe(mockProPlan.monthlyCredits);
      expect(result?.daysUntilRenewal).toBeDefined();
    });

    it('should return null when no subscription', async () => {
      subscriptionRepository.findOne.mockResolvedValue(null);

      const result = await service.getSubscriptionWithUsage(mockUserId);

      expect(result).toBeNull();
    });
  });

  describe('createSubscription', () => {
    it('should create new subscription', async () => {
      subscriptionRepository.findOne
        .mockResolvedValueOnce(null) // getCurrentSubscription
        .mockResolvedValueOnce({ ...mockSubscription }); // after save
      planRepository.findOne.mockResolvedValue(mockProPlan);
      subscriptionRepository.create.mockReturnValue(mockSubscription);
      subscriptionRepository.save.mockResolvedValue(mockSubscription);

      const result = await service.createSubscription(mockUserId, {
        planType: PlanType.PRO,
        billingInterval: BillingInterval.MONTHLY,
      });

      expect(result).toBeDefined();
      expect(eventEmitter.emit).toHaveBeenCalled();
      expect(mockManager.query).toHaveBeenCalledWith('SELECT pg_advisory_xact_lock(hashtext($1))', [
        `subscription:create:${mockUserId}`,
      ]);
    });

    it('should throw ConflictException when user already has paid subscription', async () => {
      subscriptionRepository.findOne.mockResolvedValue({
        ...mockSubscription,
        plan: mockProPlan,
      });

      await expect(
        service.createSubscription(mockUserId, {
          planType: PlanType.ENTERPRISE,
        }),
      ).rejects.toThrow(ConflictException);
    });

    it('should upgrade from free plan', async () => {
      const freeSubscription = {
        ...mockSubscription,
        plan: mockFreePlan,
        planId: mockFreePlan.id,
      };
      subscriptionRepository.findOne
        .mockResolvedValueOnce(freeSubscription) // existing free
        .mockResolvedValueOnce({ ...mockSubscription }); // after save
      planRepository.findOne.mockResolvedValue(mockProPlan);
      subscriptionRepository.create.mockReturnValue(mockSubscription);
      subscriptionRepository.save.mockResolvedValue(mockSubscription);

      const result = await service.createSubscription(mockUserId, {
        planType: PlanType.PRO,
      });

      expect(result).toBeDefined();
      expect(subscriptionRepository.update).toHaveBeenCalled();
    });
  });

  describe('changePlan', () => {
    it('should change plan immediately on upgrade', async () => {
      subscriptionRepository.findOne.mockResolvedValue({
        ...mockSubscription,
        plan: mockProPlan,
      });
      planRepository.findOne.mockResolvedValue(mockEnterprisePlan);
      subscriptionRepository.save.mockResolvedValue({
        ...mockSubscription,
        plan: mockEnterprisePlan,
      });

      const result = await service.changePlan(mockUserId, {
        newPlanType: PlanType.ENTERPRISE,
      });

      expect(result).toBeDefined();
      expect(eventEmitter.emit).toHaveBeenCalled();
    });

    it('should throw NotFoundException when no active subscription', async () => {
      subscriptionRepository.findOne.mockResolvedValue(null);

      await expect(
        service.changePlan(mockUserId, { newPlanType: PlanType.ENTERPRISE }),
      ).rejects.toThrow(NotFoundException);
    });

    it('should throw BadRequestException when already on same plan', async () => {
      subscriptionRepository.findOne.mockResolvedValue({
        ...mockSubscription,
        plan: mockProPlan,
      });
      planRepository.findOne.mockResolvedValue(mockProPlan);

      await expect(service.changePlan(mockUserId, { newPlanType: PlanType.PRO })).rejects.toThrow(
        BadRequestException,
      );
    });

    it('should schedule downgrade at period end', async () => {
      subscriptionRepository.findOne.mockResolvedValue({
        ...mockSubscription,
        plan: mockEnterprisePlan,
      });
      planRepository.findOne.mockResolvedValue(mockProPlan);
      subscriptionRepository.save.mockResolvedValue({
        ...mockSubscription,
        metadata: { pendingPlanChange: expect.any(Object) },
      });

      const result = await service.changePlan(mockUserId, {
        newPlanType: PlanType.PRO,
        immediate: false,
      });

      expect(result).toBeDefined();
      expect(subscriptionRepository.save).toHaveBeenCalledWith(
        expect.objectContaining({
          metadata: expect.objectContaining({
            pendingPlanChange: expect.any(Object),
          }),
        }),
      );
    });
  });

  describe('cancelSubscription', () => {
    it('should emit cancel event after successful immediate free subscription creation', async () => {
      subscriptionRepository.findOne
        .mockResolvedValueOnce({
          ...mockSubscription,
          plan: mockProPlan,
        })
        .mockResolvedValueOnce(null);
      planRepository.findOne.mockResolvedValue(mockFreePlan);
      subscriptionRepository.create.mockReturnValue({
        ...mockSubscription,
        plan: mockFreePlan,
      });
      subscriptionRepository.save.mockResolvedValue({
        ...mockSubscription,
        status: SubscriptionStatus.EXPIRED,
      });

      const result = await service.cancelSubscription(mockUserId, {
        immediate: true,
      });

      expect(result.status).toBe(SubscriptionStatus.EXPIRED);
      expect(eventEmitter.emit).toHaveBeenCalledWith(
        SubscriptionEventType.CANCELLED,
        expect.any(Object),
      );
      expect(dataSource.transaction).toHaveBeenCalled();
      expect(subscriptionRepository.createEntity).toHaveBeenCalled();
    });

    it('should not emit cancel event when immediate free subscription creation fails', async () => {
      subscriptionRepository.findOne
        .mockResolvedValueOnce({
          ...mockSubscription,
          plan: mockProPlan,
        })
        .mockResolvedValueOnce(null);
      planRepository.findOne.mockResolvedValue(mockFreePlan);
      subscriptionRepository.createEntity.mockRejectedValue(
        new Error('failed to persist free subscription'),
      );

      await expect(service.cancelSubscription(mockUserId, { immediate: true })).rejects.toThrow(
        InternalServerErrorException,
      );

      expect(eventEmitter.emit).not.toHaveBeenCalled();
      expect(subscriptionRepository.createEntity).toHaveBeenCalled();
    });

    it('should still emit cancel event when active free subscription already exists', async () => {
      subscriptionRepository.findOne
        .mockResolvedValueOnce({
          ...mockSubscription,
          plan: mockProPlan,
        })
        .mockResolvedValueOnce({
          ...mockSubscription,
          id: `${mockSubscriptionId}-free`,
          plan: mockFreePlan,
          status: SubscriptionStatus.ACTIVE,
        });
      planRepository.findOne.mockResolvedValue(mockFreePlan);
      subscriptionRepository.create.mockReturnValue({
        ...mockSubscription,
        plan: mockFreePlan,
      });
      subscriptionRepository.save.mockResolvedValue({
        ...mockSubscription,
        status: SubscriptionStatus.EXPIRED,
      });

      const result = await service.cancelSubscription(mockUserId, {
        immediate: true,
      });

      expect(result.status).toBe(SubscriptionStatus.EXPIRED);
      expect(eventEmitter.emit).toHaveBeenCalledWith(
        SubscriptionEventType.CANCELLED,
        expect.any(Object),
      );
      expect(subscriptionRepository.createEntity).not.toHaveBeenCalled();
      expect(subscriptionRepository.findOne).toHaveBeenNthCalledWith(2, {
        where: {
          userId: mockUserId,
          planId: mockFreePlan.id,
          status: expect.any(Array),
        },
      });
    });

    it('should cancel subscription at period end', async () => {
      subscriptionRepository.findOne.mockResolvedValueOnce({
        ...mockSubscription,
        plan: mockProPlan,
      });
      planRepository.findOne.mockResolvedValue(mockFreePlan);
      subscriptionRepository.save.mockResolvedValue({
        ...mockSubscription,
        status: SubscriptionStatus.CANCELED,
      });

      const result = await service.cancelSubscription(mockUserId, {
        immediate: false,
      });

      expect(result.status).toBe(SubscriptionStatus.CANCELED);
      expect(result.cancelAt).toBeDefined();
    });

    it('should cancel subscription immediately', async () => {
      subscriptionRepository.findOne
        .mockResolvedValueOnce({
          ...mockSubscription,
          plan: mockProPlan,
        })
        .mockResolvedValueOnce(null);
      planRepository.findOne.mockResolvedValue(mockFreePlan);
      subscriptionRepository.create.mockReturnValue({
        ...mockSubscription,
        plan: mockFreePlan,
      });
      subscriptionRepository.save.mockResolvedValue({
        ...mockSubscription,
        status: SubscriptionStatus.EXPIRED,
      });

      const result = await service.cancelSubscription(mockUserId, {
        immediate: true,
      });

      expect(result.status).toBe(SubscriptionStatus.EXPIRED);
    });

    it('should throw NotFoundException when no subscription', async () => {
      subscriptionRepository.findOne.mockResolvedValue(null);

      await expect(service.cancelSubscription(mockUserId, {})).rejects.toThrow(NotFoundException);
    });

    it('should throw BadRequestException when trying to cancel free plan', async () => {
      subscriptionRepository.findOne.mockResolvedValue({
        ...mockSubscription,
        plan: mockFreePlan,
      });

      await expect(service.cancelSubscription(mockUserId, {})).rejects.toThrow(BadRequestException);
    });
  });

  describe('updateSubscription', () => {
    it('should update autoRenew setting', async () => {
      subscriptionRepository.findOne.mockResolvedValue(mockSubscription);
      subscriptionRepository.save.mockResolvedValue({
        ...mockSubscription,
        autoRenew: false,
      });

      const result = await service.updateSubscription(mockUserId, {
        autoRenew: false,
      });

      expect(result.autoRenew).toBe(false);
    });

    it('should throw NotFoundException when no subscription', async () => {
      subscriptionRepository.findOne.mockResolvedValue(null);

      await expect(service.updateSubscription(mockUserId, { autoRenew: false })).rejects.toThrow(
        NotFoundException,
      );
    });
  });

  describe('reactivateSubscription', () => {
    it('should reactivate cancelled subscription', async () => {
      const cancelledSubscription = {
        ...mockSubscription,
        status: SubscriptionStatus.CANCELED,
        cancelAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000),
      };
      subscriptionRepository.findOne.mockResolvedValue(cancelledSubscription);
      subscriptionRepository.save.mockResolvedValue({
        ...cancelledSubscription,
        status: SubscriptionStatus.ACTIVE,
        canceledAt: null,
        cancelAt: null,
      });

      const result = await service.reactivateSubscription(mockUserId);

      expect(result.status).toBe(SubscriptionStatus.ACTIVE);
      expect(result.autoRenew).toBe(true);
      expect(mockManager.query).toHaveBeenCalledWith(
        'SELECT pg_advisory_xact_lock(hashtext($1))',
        [`subscription:reactivate:${mockUserId}`],
      );
    });

    it('should throw NotFoundException when no cancelled subscription', async () => {
      subscriptionRepository.findOne.mockResolvedValue(null);

      await expect(service.reactivateSubscription(mockUserId)).rejects.toThrow(NotFoundException);
    });

    it('should throw BadRequestException when subscription already expired', async () => {
      subscriptionRepository.findOne.mockResolvedValue({
        ...mockSubscription,
        status: SubscriptionStatus.CANCELED,
        cancelAt: new Date(Date.now() - 24 * 60 * 60 * 1000), // yesterday
      });

      await expect(service.reactivateSubscription(mockUserId)).rejects.toThrow(BadRequestException);
    });
  });

  describe('startTrial', () => {
    it('should start trial and emit created event', async () => {
      subscriptionRepository.findOne.mockResolvedValue({
        ...mockSubscription,
        status: SubscriptionStatus.TRIALING,
        plan: mockProPlan,
      });
      mockQueryGetMany.mockResolvedValue([]);
      planRepository.findOne.mockResolvedValue(mockProPlan);
      subscriptionRepository.create.mockReturnValue(mockSubscription);
      subscriptionRepository.save.mockResolvedValue({
        ...mockSubscription,
        status: SubscriptionStatus.TRIALING,
        plan: mockProPlan,
      });

      const result = await service.startTrial(mockUserId, { trialDays: 7 });

      expect(result).toBeDefined();
      expect(mockQueryGetMany).toHaveBeenCalled();
      expect(dataSource.transaction).toHaveBeenCalled();
      expect(mockManager.query).toHaveBeenCalledWith('SELECT pg_advisory_xact_lock(hashtext($1))', [
        `subscription:startTrial:${mockUserId}`,
      ]);
      expect(subscriptionRepository.create).toHaveBeenCalledWith(
        expect.objectContaining({
          userId: mockUserId,
          status: SubscriptionStatus.TRIALING,
          planId: mockProPlan.id,
          autoRenew: false,
        }),
      );
      expect(eventEmitter.emit).toHaveBeenCalledWith(
        SubscriptionEventType.CREATED,
        expect.objectContaining({
          payload: expect.objectContaining({ userId: mockUserId }),
        }),
      );
    });

    it('should reject startTrial when active paid subscription already exists', async () => {
      mockQueryGetMany.mockResolvedValue([
        {
          ...mockSubscription,
          plan: mockProPlan,
          status: SubscriptionStatus.ACTIVE,
          trialEnd: null,
        },
      ]);
      planRepository.findOne.mockResolvedValue(mockProPlan);

      await expect(service.startTrial(mockUserId)).rejects.toThrow(ConflictException);
    });

    it('should reject startTrial when trial was already used', async () => {
      mockQueryGetMany.mockResolvedValue([
        {
          ...mockSubscription,
          plan: mockProPlan,
          status: SubscriptionStatus.CANCELED,
          trialEnd: new Date(),
        },
      ]);
      planRepository.findOne.mockResolvedValue(mockProPlan);

      await expect(service.startTrial(mockUserId)).rejects.toThrow(ConflictException);
    });

    it('should reject startTrial when trial is already active', async () => {
      mockQueryGetMany.mockResolvedValue([
        {
          ...mockSubscription,
          plan: mockProPlan,
          status: SubscriptionStatus.TRIALING,
          trialEnd: new Date(Date.now() + 1000 * 60 * 60),
        },
      ]);
      planRepository.findOne.mockResolvedValue(mockProPlan);

      await expect(service.startTrial(mockUserId)).rejects.toThrow(ConflictException);
      expect(subscriptionRepository.save).not.toHaveBeenCalled();
    });
  });

  describe('getSubscriptionHistory', () => {
    it('should return paginated subscription history', async () => {
      subscriptionRepository.findAndCount.mockResolvedValue([[mockSubscription], 1]);

      const result = await service.getSubscriptionHistory(mockUserId, {
        page: 1,
        limit: 10,
      });

      expect(result.items).toHaveLength(1);
      expect(result.total).toBe(1);
      expect(result.page).toBe(1);
    });

    it('should filter by status', async () => {
      subscriptionRepository.findAndCount.mockResolvedValue([[], 0]);

      await service.getSubscriptionHistory(mockUserId, {
        status: SubscriptionStatus.ACTIVE,
      });

      expect(subscriptionRepository.findAndCount).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({
            status: SubscriptionStatus.ACTIVE,
          }),
        }),
      );
    });
  });

  describe('renewSubscription', () => {
    it('should renew subscription and grant credits', async () => {
      subscriptionRepository.findOne.mockResolvedValue(mockSubscription);
      subscriptionRepository.save.mockResolvedValue(mockSubscription);

      await service.renewSubscription(mockSubscriptionId);

      expect(eventEmitter.emit).toHaveBeenCalled();
      expect(mockManager.query).toHaveBeenCalledWith('SELECT pg_advisory_xact_lock(hashtext($1))', [
        `subscription:renew:${mockSubscriptionId}`,
      ]);
    });

    it('should throw NotFoundException when subscription not found', async () => {
      subscriptionRepository.findOne.mockResolvedValue(null);

      await expect(service.renewSubscription(mockSubscriptionId)).rejects.toThrow(
        NotFoundException,
      );
    });
  });

  describe('processExpiredSubscriptions', () => {
    it('should expire subscriptions and create free subscriptions', async () => {
      const expiringSubscription = {
        ...mockSubscription,
        status: SubscriptionStatus.CANCELED,
        cancelAt: new Date(),
      };
      subscriptionRepository.findExpiredOrExpiring.mockResolvedValue([expiringSubscription]);
      planRepository.findOne.mockResolvedValue(mockFreePlan);
      subscriptionRepository.findOne.mockResolvedValue(null);
      subscriptionRepository.create.mockReturnValue({
        ...mockSubscription,
        plan: mockFreePlan,
      });
      subscriptionRepository.save.mockResolvedValue(expiringSubscription);

      const count = await service.processExpiredSubscriptions();

      expect(count).toBe(1);
    });

    it('should return 0 when no subscriptions to expire', async () => {
      subscriptionRepository.findExpiredOrExpiring.mockResolvedValue([]);

      const count = await service.processExpiredSubscriptions();

      expect(count).toBe(0);
    });

    it('should skip creating free subscription when active free already exists', async () => {
      const expiringSubscription = {
        ...mockSubscription,
        status: SubscriptionStatus.CANCELED,
        cancelAt: new Date(),
      };
      subscriptionRepository.findExpiredOrExpiring.mockResolvedValue([expiringSubscription]);
      planRepository.findOne.mockResolvedValue(mockFreePlan);
      subscriptionRepository.findOne.mockResolvedValue({
        ...mockSubscription,
        id: `${mockSubscriptionId}-free`,
        plan: mockFreePlan,
        status: SubscriptionStatus.ACTIVE,
      });
      subscriptionRepository.save.mockResolvedValue(expiringSubscription);

      const count = await service.processExpiredSubscriptions();

      expect(count).toBe(1);
      expect(subscriptionRepository.create).not.toHaveBeenCalled();
    });
  });

  describe('processExpiredTrials', () => {
    it('should expire trials and create free subscriptions', async () => {
      const expiredTrial = {
        ...mockSubscription,
        status: SubscriptionStatus.TRIALING,
        trialEnd: new Date(Date.now() - 1000),
        plan: mockProPlan,
      };
      subscriptionRepository.findExpiredTrials.mockResolvedValue([expiredTrial]);
      subscriptionRepository.findOne.mockResolvedValue(null);
      subscriptionRepository.create.mockReturnValue({
        ...mockSubscription,
        plan: mockFreePlan,
      });
      subscriptionRepository.save.mockResolvedValue(expiredTrial);

      const count = await service.processExpiredTrials();

      expect(count).toBe(1);
      expect(subscriptionRepository.findExpiredTrials).toHaveBeenCalledWith(expect.any(Date));
      expect(subscriptionRepository.create).toHaveBeenCalled();
    });

    it('should skip trial free promotion when active free exists', async () => {
      const expiredTrial = {
        ...mockSubscription,
        status: SubscriptionStatus.TRIALING,
        trialEnd: new Date(Date.now() - 1000),
        plan: mockProPlan,
      };
      subscriptionRepository.findExpiredTrials.mockResolvedValue([expiredTrial]);
      subscriptionRepository.findOne.mockResolvedValue({
        ...mockSubscription,
        id: `${mockSubscriptionId}-free`,
        plan: mockFreePlan,
        status: SubscriptionStatus.ACTIVE,
      });
      subscriptionRepository.save.mockResolvedValue(expiredTrial);

      const count = await service.processExpiredTrials();

      expect(count).toBe(1);
      expect(subscriptionRepository.create).not.toHaveBeenCalled();
    });
  });
});
