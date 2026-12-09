/**
 * Subscription API Tests
 * Tests cover subscription management, plans, trials, and pricing
 */

import { describe, it, expect, beforeEach, vi } from 'vitest';
import {
  getPlans,
  getCurrentSubscription,
  getSubscriptionWithUsage,
  createSubscription,
  changePlan,
  cancelSubscription,
  reactivateSubscription,
  updateSubscription,
  getTrialStatus,
  startTrial,
  formatPriceKrw,
  calculateYearlySavings,
  calculateYearlySavingsPercent,
  type Subscription,
  type SubscriptionPlan,
  type SubscriptionWithUsage,
  type PlansListResponse,
  type TrialStatus,
} from '../subscription';

// Mock the api client
vi.mock('../client', () => ({
  api: {
    get: vi.fn(),
    post: vi.fn(),
    patch: vi.fn(),
  },
}));

// Mock i18n
vi.mock('@/lib/utils', () => ({
  getI18nLocale: () => 'ko-KR',
  formatPriceKrw: (price: number) => `₩${price.toLocaleString('ko-KR')}`,
}));

import { api } from '../client';

describe('Subscription API', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  const mockPlans: SubscriptionPlan[] = [
    {
      id: 'plan-free',
      type: 'free',
      name: 'Free',
      monthlyPriceKrw: 0,
      yearlyPriceKrw: 0,
      monthlyCredits: 100,
      features: {
        monthlyCredits: 100,
        maxTeamMembers: 1,
        maxWorkspaces: 1,
        maxCanvasesPerWorkspace: 5,
        maxStorageMb: 100,
        aiPriority: 1,
        realtimeCollaboration: false,
        versionHistory: false,
        historyRetentionDays: 7,
        exportEnabled: false,
        apiAccess: false,
        customBranding: false,
        prioritySupport: false,
        ssoEnabled: false,
      },
      isActive: true,
    },
    {
      id: 'plan-pro',
      type: 'pro',
      name: 'Pro',
      monthlyPriceKrw: 99000,
      yearlyPriceKrw: 990000,
      monthlyCredits: 10000,
      features: {
        monthlyCredits: 10000,
        maxTeamMembers: 10,
        maxWorkspaces: 5,
        maxCanvasesPerWorkspace: 100,
        maxStorageMb: 1000,
        aiPriority: 5,
        realtimeCollaboration: true,
        versionHistory: true,
        historyRetentionDays: 90,
        exportEnabled: true,
        apiAccess: true,
        customBranding: false,
        prioritySupport: true,
        ssoEnabled: false,
      },
      isActive: true,
    },
  ];

  describe('getPlans', () => {
    it('should fetch all available subscription plans', async () => {
      const mockResponse: PlansListResponse = {
        plans: mockPlans,
      };

      vi.mocked(api.get).mockResolvedValue(mockResponse);

      const result = await getPlans();

      expect(api.get).toHaveBeenCalledWith('/subscriptions/plans', { skipAuth: true });
      expect(result.plans).toHaveLength(2);
      expect(result.plans[0].type).toBe('free');
      expect(result.plans[1].type).toBe('pro');
    });

    it('should handle empty plans response', async () => {
      vi.mocked(api.get).mockResolvedValue({ plans: [] });

      const result = await getPlans();

      expect(result.plans).toHaveLength(0);
    });
  });

  describe('getCurrentSubscription', () => {
    it('should fetch current user subscription', async () => {
      const mockSubscription: Subscription = {
        id: 'sub-1',
        userId: 'user-1',
        plan: mockPlans[1], // Pro plan
        status: 'active',
        billingInterval: 'monthly',
        currentPeriodStart: '2024-01-15',
        currentPeriodEnd: '2024-02-15',
        autoRenew: true,
        createdAt: '2024-01-15',
      };

      vi.mocked(api.get).mockResolvedValue(mockSubscription);

      const result = await getCurrentSubscription();

      expect(api.get).toHaveBeenCalledWith('/subscriptions/current');
      expect(result?.id).toBe('sub-1');
      expect(result?.status).toBe('active');
      expect(result?.plan.type).toBe('pro');
    });

    it('should return null for unauthenticated users', async () => {
      vi.mocked(api.get).mockResolvedValue(null);

      const result = await getCurrentSubscription();

      expect(result).toBeNull();
    });
  });

  describe('getSubscriptionWithUsage', () => {
    it('should fetch subscription with usage statistics', async () => {
      const mockUsageData: SubscriptionWithUsage = {
        id: 'sub-1',
        userId: 'user-1',
        plan: mockPlans[1], // Pro plan
        status: 'active',
        billingInterval: 'monthly',
        currentPeriodStart: '2024-01-15',
        currentPeriodEnd: '2024-02-15',
        autoRenew: true,
        createdAt: '2024-01-15',
        creditsUsed: 2500,
        creditsRemaining: 7500,
        monthlyLimit: 10000,
        usagePercent: 25,
        daysUntilRenewal: 10,
      };

      vi.mocked(api.get).mockResolvedValue(mockUsageData);

      const result = await getSubscriptionWithUsage();

      expect(api.get).toHaveBeenCalledWith('/subscriptions/current/usage');
      expect(result?.creditsUsed).toBe(2500);
      expect(result?.usagePercent).toBe(25);
      expect(result?.daysUntilRenewal).toBe(10);
    });

    it('should calculate usage percentage correctly', async () => {
      const mockUsageData: SubscriptionWithUsage = {
        id: 'sub-1',
        userId: 'user-1',
        plan: mockPlans[1],
        status: 'active',
        billingInterval: 'monthly',
        currentPeriodStart: '2024-01-15',
        currentPeriodEnd: '2024-02-15',
        autoRenew: true,
        createdAt: '2024-01-15',
        creditsUsed: 9000,
        creditsRemaining: 1000,
        monthlyLimit: 10000,
        usagePercent: 90,
        daysUntilRenewal: 5,
      };

      vi.mocked(api.get).mockResolvedValue(mockUsageData);

      const result = await getSubscriptionWithUsage();

      expect(result?.usagePercent).toBe(90);
      expect(result?.creditsRemaining).toBe(1000);
    });
  });

  describe('createSubscription', () => {
    it('should create a subscription for a plan', async () => {
      const mockSubscription: Subscription = {
        id: 'sub-1',
        userId: 'user-1',
        plan: mockPlans[1],
        status: 'active',
        billingInterval: 'monthly',
        currentPeriodStart: '2024-01-15',
        currentPeriodEnd: '2024-02-15',
        autoRenew: true,
        createdAt: '2024-01-15',
      };

      vi.mocked(api.post).mockResolvedValue(mockSubscription);

      const result = await createSubscription({
        planType: 'pro',
        billingInterval: 'monthly',
      });

      expect(api.post).toHaveBeenCalledWith('/subscriptions', {
        planType: 'pro',
        billingInterval: 'monthly',
      });
      expect(result.plan.type).toBe('pro');
      expect(result.status).toBe('active');
    });

    it('should create subscription with trial', async () => {
      const mockSubscription: Subscription = {
        id: 'sub-1',
        userId: 'user-1',
        plan: mockPlans[1],
        status: 'trialing',
        billingInterval: 'monthly',
        currentPeriodStart: '2024-01-15',
        currentPeriodEnd: '2024-02-15',
        autoRenew: true,
        trialEnd: '2024-01-29',
        createdAt: '2024-01-15',
      };

      vi.mocked(api.post).mockResolvedValue(mockSubscription);

      const result = await createSubscription({
        planType: 'pro',
        trial: true,
        trialDays: 14,
      });

      expect(api.post).toHaveBeenCalledWith('/subscriptions', {
        planType: 'pro',
        trial: true,
        trialDays: 14,
      });
      expect(result.status).toBe('trialing');
      expect(result.trialEnd).toBe('2024-01-29');
    });

    it('should apply promo code', async () => {
      const mockSubscription: Subscription = {
        id: 'sub-1',
        userId: 'user-1',
        plan: mockPlans[1],
        status: 'active',
        billingInterval: 'monthly',
        currentPeriodStart: '2024-01-15',
        currentPeriodEnd: '2024-02-15',
        autoRenew: true,
        createdAt: '2024-01-15',
      };

      vi.mocked(api.post).mockResolvedValue(mockSubscription);

      const result = await createSubscription({
        planType: 'pro',
        promoCode: 'SAVE20',
      });

      expect(api.post).toHaveBeenCalledWith('/subscriptions', {
        planType: 'pro',
        promoCode: 'SAVE20',
      });
      expect(result.id).toBe('sub-1');
    });
  });

  describe('changePlan', () => {
    it('should upgrade to a higher plan', async () => {
      const mockUpdatedSubscription: Subscription = {
        id: 'sub-1',
        userId: 'user-1',
        plan: mockPlans[1], // Changed to Pro
        status: 'active',
        billingInterval: 'monthly',
        currentPeriodStart: '2024-01-15',
        currentPeriodEnd: '2024-02-15',
        autoRenew: true,
        createdAt: '2024-01-15',
      };

      vi.mocked(api.post).mockResolvedValue(mockUpdatedSubscription);

      const result = await changePlan({
        newPlanType: 'pro',
        immediate: true,
      });

      expect(api.post).toHaveBeenCalledWith('/subscriptions/change-plan', {
        newPlanType: 'pro',
        immediate: true,
      });
      expect(result.plan.type).toBe('pro');
    });

    it('should downgrade to a lower plan', async () => {
      const mockUpdatedSubscription: Subscription = {
        id: 'sub-1',
        userId: 'user-1',
        plan: mockPlans[0], // Changed to Free
        status: 'active',
        billingInterval: 'monthly',
        currentPeriodStart: '2024-01-15',
        currentPeriodEnd: '2024-02-15',
        autoRenew: true,
        createdAt: '2024-01-15',
      };

      vi.mocked(api.post).mockResolvedValue(mockUpdatedSubscription);

      const result = await changePlan({
        newPlanType: 'free',
        immediate: false,
      });

      expect(api.post).toHaveBeenCalledWith('/subscriptions/change-plan', {
        newPlanType: 'free',
        immediate: false,
      });
      expect(result.plan.type).toBe('free');
    });

    it('should change billing interval', async () => {
      const mockUpdatedSubscription: Subscription = {
        id: 'sub-1',
        userId: 'user-1',
        plan: mockPlans[1],
        status: 'active',
        billingInterval: 'yearly',
        currentPeriodStart: '2024-01-15',
        currentPeriodEnd: '2025-01-15',
        autoRenew: true,
        createdAt: '2024-01-15',
      };

      vi.mocked(api.post).mockResolvedValue(mockUpdatedSubscription);

      const result = await changePlan({
        newPlanType: 'pro',
        billingInterval: 'yearly',
      });

      expect(result.billingInterval).toBe('yearly');
    });
  });

  describe('cancelSubscription', () => {
    it('should cancel subscription at end of period', async () => {
      const mockCanceled: Subscription = {
        id: 'sub-1',
        userId: 'user-1',
        plan: mockPlans[1],
        status: 'canceled',
        billingInterval: 'monthly',
        currentPeriodStart: '2024-01-15',
        currentPeriodEnd: '2024-02-15',
        autoRenew: false,
        cancelAt: '2024-02-15',
        createdAt: '2024-01-15',
      };

      vi.mocked(api.post).mockResolvedValue(mockCanceled);

      const result = await cancelSubscription({
        immediate: false,
        reason: 'Not needed anymore',
      });

      expect(api.post).toHaveBeenCalledWith('/subscriptions/cancel', {
        immediate: false,
        reason: 'Not needed anymore',
      });
      expect(result.status).toBe('canceled');
      expect(result.autoRenew).toBe(false);
    });

    it('should cancel subscription immediately', async () => {
      const mockCanceled: Subscription = {
        id: 'sub-1',
        userId: 'user-1',
        plan: mockPlans[1],
        status: 'canceled',
        billingInterval: 'monthly',
        currentPeriodStart: '2024-01-15',
        currentPeriodEnd: '2024-01-15',
        autoRenew: false,
        canceledAt: '2024-01-15',
        createdAt: '2024-01-15',
      };

      vi.mocked(api.post).mockResolvedValue(mockCanceled);

      const result = await cancelSubscription({
        immediate: true,
      });

      expect(api.post).toHaveBeenCalledWith('/subscriptions/cancel', {
        immediate: true,
      });
      expect(result.status).toBe('canceled');
    });
  });

  describe('reactivateSubscription', () => {
    it('should reactivate a canceled subscription', async () => {
      const mockReactivated: Subscription = {
        id: 'sub-1',
        userId: 'user-1',
        plan: mockPlans[1],
        status: 'active',
        billingInterval: 'monthly',
        currentPeriodStart: '2024-01-15',
        currentPeriodEnd: '2024-02-15',
        autoRenew: true,
        createdAt: '2024-01-15',
      };

      vi.mocked(api.post).mockResolvedValue(mockReactivated);

      const result = await reactivateSubscription();

      expect(api.post).toHaveBeenCalledWith('/subscriptions/reactivate');
      expect(result.status).toBe('active');
      expect(result.autoRenew).toBe(true);
    });
  });

  describe('updateSubscription', () => {
    it('should toggle auto-renew on', async () => {
      const mockUpdated: Subscription = {
        id: 'sub-1',
        userId: 'user-1',
        plan: mockPlans[1],
        status: 'active',
        billingInterval: 'monthly',
        currentPeriodStart: '2024-01-15',
        currentPeriodEnd: '2024-02-15',
        autoRenew: true,
        createdAt: '2024-01-15',
      };

      vi.mocked(api.patch).mockResolvedValue(mockUpdated);

      const result = await updateSubscription({ autoRenew: true });

      expect(api.patch).toHaveBeenCalledWith('/subscriptions', { autoRenew: true });
      expect(result.autoRenew).toBe(true);
    });

    it('should toggle auto-renew off', async () => {
      const mockUpdated: Subscription = {
        id: 'sub-1',
        userId: 'user-1',
        plan: mockPlans[1],
        status: 'active',
        billingInterval: 'monthly',
        currentPeriodStart: '2024-01-15',
        currentPeriodEnd: '2024-02-15',
        autoRenew: false,
        createdAt: '2024-01-15',
      };

      vi.mocked(api.patch).mockResolvedValue(mockUpdated);

      const result = await updateSubscription({ autoRenew: false });

      expect(api.patch).toHaveBeenCalledWith('/subscriptions', { autoRenew: false });
      expect(result.autoRenew).toBe(false);
    });
  });

  describe('Trial management', () => {
    describe('getTrialStatus', () => {
      it('should check if user can start trial', async () => {
        const mockStatus: TrialStatus = {
          canStartTrial: true,
          trialDays: 14,
        };

        vi.mocked(api.get).mockResolvedValue(mockStatus);

        const result = await getTrialStatus();

        expect(api.get).toHaveBeenCalledWith('/subscriptions/trial');
        expect(result.canStartTrial).toBe(true);
        expect(result.trialDays).toBe(14);
      });

      it('should report when trial is already active', async () => {
        const mockStatus: TrialStatus = {
          canStartTrial: false,
          reason: 'trial_active',
          trialEnd: '2024-01-29',
          daysRemaining: 5,
        };

        vi.mocked(api.get).mockResolvedValue(mockStatus);

        const result = await getTrialStatus();

        expect(result.canStartTrial).toBe(false);
        expect(result.reason).toBe('trial_active');
        expect(result.daysRemaining).toBe(5);
      });

      it('should report when trial was already used', async () => {
        const mockStatus: TrialStatus = {
          canStartTrial: false,
          reason: 'trial_used',
        };

        vi.mocked(api.get).mockResolvedValue(mockStatus);

        const result = await getTrialStatus();

        expect(result.canStartTrial).toBe(false);
        expect(result.reason).toBe('trial_used');
      });
    });

    describe('startTrial', () => {
      it('should start a 14-day trial by default', async () => {
        const mockSubscription: Subscription = {
          id: 'sub-1',
          userId: 'user-1',
          plan: mockPlans[1],
          status: 'trialing',
          billingInterval: 'monthly',
          currentPeriodStart: '2024-01-15',
          currentPeriodEnd: '2024-02-15',
          autoRenew: true,
          trialEnd: '2024-01-29',
          createdAt: '2024-01-15',
        };

        vi.mocked(api.post).mockResolvedValue(mockSubscription);

        const result = await startTrial();

        expect(api.post).toHaveBeenCalledWith('/subscriptions/trial', {});
        expect(result.status).toBe('trialing');
        expect(result.trialEnd).toBe('2024-01-29');
      });

      it('should start a 7-day trial', async () => {
        const mockSubscription: Subscription = {
          id: 'sub-1',
          userId: 'user-1',
          plan: mockPlans[1],
          status: 'trialing',
          billingInterval: 'monthly',
          currentPeriodStart: '2024-01-15',
          currentPeriodEnd: '2024-02-15',
          autoRenew: true,
          trialEnd: '2024-01-22',
          createdAt: '2024-01-15',
        };

        vi.mocked(api.post).mockResolvedValue(mockSubscription);

        const result = await startTrial(7);

        expect(api.post).toHaveBeenCalledWith('/subscriptions/trial', { trialDays: 7 });
        expect(result.status).toBe('trialing');
      });

      it('should start a 14-day trial explicitly', async () => {
        const mockSubscription: Subscription = {
          id: 'sub-1',
          userId: 'user-1',
          plan: mockPlans[1],
          status: 'trialing',
          billingInterval: 'monthly',
          currentPeriodStart: '2024-01-15',
          currentPeriodEnd: '2024-02-15',
          autoRenew: true,
          trialEnd: '2024-01-29',
          createdAt: '2024-01-15',
        };

        vi.mocked(api.post).mockResolvedValue(mockSubscription);

        const result = await startTrial(14);

        expect(api.post).toHaveBeenCalledWith('/subscriptions/trial', { trialDays: 14 });
        expect(result.status).toBe('trialing');
      });
    });
  });

  describe('Pricing functions', () => {
    describe('formatPriceKrw', () => {
      it('should format price in KRW', () => {
        const result = formatPriceKrw(99000);
        expect(result).toMatch(/\d+/);
        expect(result).toContain('99,000');
      });

      it('should format zero', () => {
        const result = formatPriceKrw(0);
        expect(result).toMatch(/\d+/);
      });

      it('should format large amounts', () => {
        const result = formatPriceKrw(990000);
        expect(result).toContain('990,000');
      });
    });

    describe('calculateYearlySavings', () => {
      it('should calculate absolute yearly savings', () => {
        const plan = mockPlans[1]; // Pro: 99,000/month, 990,000/year
        const savings = calculateYearlySavings(plan);

        expect(savings).toBe(198000); // (99,000 * 12) - 990,000 = 1,188,000 - 990,000
      });

      it('should return 0 for free plans', () => {
        const plan = mockPlans[0];
        const savings = calculateYearlySavings(plan);

        expect(savings).toBe(0);
      });
    });

    describe('calculateYearlySavingsPercent', () => {
      it('should calculate yearly savings percentage', () => {
        const plan = mockPlans[1]; // Pro: 99,000/month, 990,000/year
        const percent = calculateYearlySavingsPercent(plan);

        expect(percent).toBe(17); // (1,188,000 - 990,000) / 1,188,000 ≈ 16.7% ≈ 17%
      });

      it('should return 0 for free plans', () => {
        const plan = mockPlans[0];
        const percent = calculateYearlySavingsPercent(plan);

        expect(percent).toBe(0);
      });

      it('should return 0 when monthly price is 0', () => {
        const plan: SubscriptionPlan = {
          ...mockPlans[0],
          monthlyPriceKrw: 0,
          yearlyPriceKrw: 0,
        };
        const percent = calculateYearlySavingsPercent(plan);

        expect(percent).toBe(0);
      });
    });
  });
});
