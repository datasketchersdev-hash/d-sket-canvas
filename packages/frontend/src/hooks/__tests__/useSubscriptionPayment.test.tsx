import '@/__tests__/i18nForTests';

import { act, renderHook, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { ReactNode } from 'react';

import { paymentApi, subscriptionApi, type SubscriptionPlan } from '@/lib/api';
import { paymentGateway } from '@/lib/payment';
import { useSubscriptionPayment } from '../useSubscriptionPayment';

vi.mock('@/lib/api', () => {
  class ApiError extends Error {
    constructor(
      public status: number,
      message: string,
    ) {
      super(message);
    }
  }

  return {
    ApiError,
    subscriptionApi: {
      getCurrent: vi.fn(),
      getTrialStatus: vi.fn(),
      changePlan: vi.fn(),
      startTrial: vi.fn(),
    },
    paymentApi: {
      initiate: vi.fn(),
      cancelPending: vi.fn(),
    },
  };
});

vi.mock('@/lib/payment', () => ({
  paymentGateway: {
    requestPayment: vi.fn().mockResolvedValue(undefined),
  },
}));

vi.mock('@/lib/logger', () => ({
  logger: {
    error: vi.fn(),
  },
}));

const wrapper = ({ children }: { children: ReactNode }) => <MemoryRouter>{children}</MemoryRouter>;

describe('useSubscriptionPayment', () => {
  const proPlan: SubscriptionPlan = {
    id: 'plan-pro',
    type: 'pro',
    name: 'Pro',
    description: 'Pro plan',
    monthlyPriceKrw: 9900,
    yearlyPriceKrw: 99000,
    aiCreditsMonthly: 1000,
    maxCanvases: 100,
    maxStorageMb: 1024,
    features: [],
    isActive: true,
    sortOrder: 2,
  };

  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(subscriptionApi.getCurrent).mockResolvedValue(null);
    vi.mocked(subscriptionApi.getTrialStatus).mockResolvedValue({ canStartTrial: false });
    vi.mocked(paymentApi.initiate).mockResolvedValue({
      paymentId: 'pay-subscription',
      orderId: 'order-subscription',
      checkoutUrl: 'https://checkout.example.com',
      amount: 9900,
      orderName: 'Pro 월간',
    });
  });

  it('requests Toss checkout with same-origin subscription callback URLs', async () => {
    const { result } = renderHook(() => useSubscriptionPayment(), { wrapper });

    await waitFor(() => {
      expect(subscriptionApi.getCurrent).toHaveBeenCalled();
    });

    await act(async () => {
      await result.current.initiateSubscriptionPayment(proPlan, 'monthly');
    });

    expect(paymentApi.initiate).toHaveBeenCalledWith({
      type: 'subscription',
      amount: 9900,
      subscriptionId: undefined,
    });
    expect(paymentGateway.requestPayment).toHaveBeenCalledWith({
      amount: 9900,
      orderId: 'order-subscription',
      orderName: 'Pro 월간',
      successUrl: `${window.location.origin}/billing?tab=overview&success=true&type=subscription`,
      failUrl: `${window.location.origin}/billing?tab=plans&success=false`,
    });
  });
});
