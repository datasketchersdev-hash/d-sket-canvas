import '@/__tests__/i18nForTests';
/**
 * UsageDashboard Component Tests
 * Tests cover credit usage display, billing summary, and payment history
 */

import { describe, it, expect, beforeEach, vi } from 'vitest';
import { render, screen, waitFor, fireEvent } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { ReactElement } from 'react';
import type { SubscriptionWithUsage, BillingSummary } from '@/lib/api';
import UsageDashboard from '../UsageDashboard';

// Loop Task 1 cont: UsageDashboard가 react-query를 사용하므로 QueryClientProvider 래핑.
function renderWithProviders(ui: ReactElement) {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  return render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter>{ui}</MemoryRouter>
    </QueryClientProvider>,
  );
}

// Mock API modules
vi.mock('@/lib/api', () => ({
  subscriptionApi: {
    getWithUsage: vi.fn(),
  },
  paymentApi: {
    getBillingSummary: vi.fn(),
    formatPriceKrw: (price: number) => `₩${price.toLocaleString()}`,
    getPaymentTypeText: (type: string) => {
      const map: Record<string, string> = {
        subscription: '구독',
        credit_purchase: '크레딧 구매',
        refund: '환불',
      };
      return map[type] || type;
    },
    getPaymentStatusText: (status: string) => {
      const map: Record<string, string> = {
        completed: '완료',
        refunded: '환불됨',
        failed: '실패',
      };
      return map[status] || status;
    },
  },
}));

vi.mock('@/lib/logger', () => ({
  logger: {
    error: vi.fn(),
  },
}));

import { subscriptionApi, paymentApi } from '@/lib/api';

describe('UsageDashboard', () => {
  const mockSubscriptionUsage: SubscriptionWithUsage = {
    id: 'sub-1',
    userId: 'user-1',
    plan: {
      id: 'plan-pro',
      type: 'pro',
      name: 'Pro',
      description: 'Pro plan',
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

  const mockBillingSummary: BillingSummary = {
    totalSpent: 500000,
    thisMonthSpent: 150000,
    paymentCount: 5,
    nextBillingDate: '2024-02-15',
    nextBillingAmount: 99000,
    recentPayments: [
      {
        id: 'pay-1',
        userId: 'user-1',
        type: 'subscription',
        status: 'completed',
        amount: 99000,
        currency: 'KRW',
        refundedAmount: 0,
        description: 'Pro 구독',
        gateway: 'toss_payments',
        createdAt: new Date().toISOString(),
      },
    ],
  };

  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(subscriptionApi.getWithUsage).mockResolvedValue(mockSubscriptionUsage);
    vi.mocked(paymentApi.getBillingSummary).mockResolvedValue(mockBillingSummary);
  });

  it('should render loading state initially', () => {
    vi.mocked(subscriptionApi.getWithUsage).mockImplementation(
      () => new Promise(() => {}) // Never resolves
    );

    const { container } = renderWithProviders(<UsageDashboard />);

    const spinner = container.querySelector('svg.animate-spin');
    expect(spinner).toBeInTheDocument(); // Loading spinner
  });

  it('should fetch and display subscription data', async () => {
    renderWithProviders(<UsageDashboard />);

    await waitFor(() => {
      expect(subscriptionApi.getWithUsage).toHaveBeenCalled();
      expect(paymentApi.getBillingSummary).toHaveBeenCalled();
    });
  });

  it('should display current plan information', async () => {
    renderWithProviders(<UsageDashboard />);

    await waitFor(() => {
      expect(screen.getByText(/Pro 플랜/)).toBeInTheDocument();
      expect(screen.getByText(/활성 구독/)).toBeInTheDocument();
    });
  });

  it('should show credit usage statistics', async () => {
    renderWithProviders(<UsageDashboard />);

    await waitFor(() => {
      expect(screen.getByText(/2,500/)).toBeInTheDocument(); // creditsUsed
      expect(screen.getByText(/10,000/)).toBeInTheDocument(); // monthlyLimit
      expect(screen.getByText(/25% 사용/)).toBeInTheDocument();
    });
  });

  it('should display billing information', async () => {
    renderWithProviders(<UsageDashboard />);

    await waitFor(() => {
      expect(screen.getByText(/월간 결제/)).toBeInTheDocument();
      expect(screen.getByText(/10일 후 갱신/)).toBeInTheDocument();
    });
  });

  it('should show monthly spending', async () => {
    renderWithProviders(<UsageDashboard />);

    await waitFor(() => {
      expect(screen.getByText(/이번 달 사용액/)).toBeInTheDocument();
      expect(screen.getByText(/₩150,000/)).toBeInTheDocument();
    });
  });

  it('should display payment count', async () => {
    renderWithProviders(<UsageDashboard />);

    await waitFor(() => {
      expect(screen.getByText(/결제 횟수/)).toBeInTheDocument();
      expect(screen.getByText('5')).toBeInTheDocument();
      expect(screen.getByText('건')).toBeInTheDocument();
    });
  });

  it('should display recent payments', async () => {
    renderWithProviders(<UsageDashboard />);

    await waitFor(() => {
      expect(screen.getByText(/최근 결제/)).toBeInTheDocument();
      expect(screen.getByText(/Pro 구독/)).toBeInTheDocument();
      // 결제 status badge로 표시되는 "완료" (i18n: billing.history.statusLabels.completed)
      expect(screen.getAllByText(/완료/).length).toBeGreaterThan(0);
    });
  });

  it('should call onUpgrade when upgrade button is clicked', async () => {
    const mockUpgrade = vi.fn();

    const freeSubscription: SubscriptionWithUsage = {
      ...mockSubscriptionUsage,
      plan: {
        ...mockSubscriptionUsage.plan,
        type: 'free',
      },
    };

    vi.mocked(subscriptionApi.getWithUsage).mockResolvedValue(freeSubscription);

    renderWithProviders(<UsageDashboard onUpgrade={mockUpgrade} />);

    await waitFor(() => {
      const upgradeButton = screen.getByText(/업그레이드/);
      fireEvent.click(upgradeButton);
    });

    expect(mockUpgrade).toHaveBeenCalled();
  });

  it('should call onBuyCredits when buy credits button is clicked', async () => {
    const mockBuyCredits = vi.fn();

    renderWithProviders(<UsageDashboard onBuyCredits={mockBuyCredits} />);

    await waitFor(() => {
      const buyButton = screen.getByText(/크레딧 충전/);
      fireEvent.click(buyButton);
    });

    expect(mockBuyCredits).toHaveBeenCalled();
  });

  it('should show low credit warning when usage is high', async () => {
    const highUsageSubscription: SubscriptionWithUsage = {
      ...mockSubscriptionUsage,
      usagePercent: 85,
      creditsUsed: 8500,
      creditsRemaining: 1500,
    };

    vi.mocked(subscriptionApi.getWithUsage).mockResolvedValue(highUsageSubscription);

    renderWithProviders(<UsageDashboard />);

    await waitFor(() => {
      expect(screen.getByText(/크레딧이 부족합니다/)).toBeInTheDocument();
    });
  });

  it('should display total spent amount', async () => {
    renderWithProviders(<UsageDashboard />);

    await waitFor(() => {
      expect(screen.getByText(/총 누적/)).toBeInTheDocument();
      expect(screen.getByText(/₩500,000/)).toBeInTheDocument();
    });
  });

  it('should handle API error gracefully', async () => {
    const error = new Error('API Error');
    vi.mocked(subscriptionApi.getWithUsage).mockRejectedValue(error);

    renderWithProviders(<UsageDashboard />);

    await waitFor(() => {
      expect(subscriptionApi.getWithUsage).toHaveBeenCalled();
    });
  });

  it('should handle null subscription gracefully', async () => {
    vi.mocked(subscriptionApi.getWithUsage).mockResolvedValue(null);

    renderWithProviders(<UsageDashboard />);

    await waitFor(() => {
      expect(subscriptionApi.getWithUsage).toHaveBeenCalled();
    });
  });

  it('should apply custom className', async () => {
    const { container } = renderWithProviders(<UsageDashboard className="custom-class" />);

    await waitFor(() => {
      const wrapper = container.querySelector('.custom-class');
      expect(wrapper).toBeInTheDocument();
    });
  });
});
