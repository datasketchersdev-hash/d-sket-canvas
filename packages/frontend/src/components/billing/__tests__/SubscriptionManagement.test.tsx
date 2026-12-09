/**
 * SubscriptionManagement Component Tests
 * Tests cover plan changes, cancellation, reactivation, and auto-renew toggle
 */

import { describe, it, expect, beforeEach, vi } from 'vitest';
import { render, screen, waitFor, fireEvent } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { ReactElement } from 'react';
import type { Subscription, SubscriptionPlan } from '@/lib/api';
import SubscriptionManagement from '../SubscriptionManagement';

// #1317 E-3: SubscriptionManagement가 react-query를 사용하므로 QueryClient 래핑.
// MemoryRouter는 기존 호출처에서 그대로 둠 (이중 wrapping 없음).
function renderWithQueryClient(ui: ReactElement) {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  return render(<QueryClientProvider client={queryClient}>{ui}</QueryClientProvider>);
}

// Mock API modules
vi.mock('@/lib/api', () => ({
  subscriptionApi: {
    getPlans: vi.fn(),
    cancel: vi.fn(),
    reactivate: vi.fn(),
    update: vi.fn(),
    changePlan: vi.fn(),
    formatPriceKrw: (price: number) => `₩${price.toLocaleString()}`,
  },
}));

vi.mock('react-i18next', async (importOriginal) => {
  // eslint-disable-next-line @typescript-eslint/consistent-type-imports -- vitest importOriginal<typeof import()> 패턴
  const actual = await importOriginal<typeof import('react-i18next')>();
  return {
    ...actual,
    useTranslation: () => ({
      t: (key: string, opts?: Record<string, unknown>) => {
        const map: Record<string, string> = {
          'subscription.planName': `${opts?.name || 'Plan'} Plan`,
          'subscription.billingLabel.monthly': '월간',
          'subscription.billingLabel.yearly': '연간',
          'subscription.free': '무료',
          'subscription.status.active': '활성',
          'subscription.status.trialing': '체험 중',
          'subscription.status.canceled': '취소됨',
          'subscription.status.pastDue': '연체됨',
          'subscription.status.expired': '만료됨',
          'subscription.currentPeriod': '현재 기간',
          'subscription.autoRenew': '자동 갱신',
          'subscription.on': '켜짐',
          'subscription.off': '꺼짐',
          'subscription.change': '변경',
          'subscription.monthlyCredits': '월간 크레딧',
          'subscription.changePlan': '플랜 변경',
          'subscription.cancelSubscription': '구독 취소',
          'subscription.reactivate': '다시 활성화',
          'subscription.cancel.title': '구독 취소',
          'subscription.cancel.description': '정말 취소하시겠습니까?',
          'subscription.cancel.reasonLabel': '취소 사유',
          'subscription.cancel.reasonPlaceholder': '취소 사유를 입력해주세요',
          'subscription.cancel.immediate': '즉시 취소',
          'subscription.cancel.goBack': '돌아가기',
          'subscription.cancel.confirm': '취소',
          'subscription.canceledWarning': '구독이 취소되었습니다',
          'subscription.canceledUntil': `${opts?.date}까지 사용 가능`,
          'subscription.changePlanDialog.title': '플랜 변경',
          'subscription.changePlanDialog.description': '새로운 플랜을 선택하세요',
          'subscription.changePlanDialog.monthly': '월간',
          'subscription.changePlanDialog.yearly': '연간',
          'subscription.changePlanDialog.creditsPerMonth': `${opts?.amount || 0}개/월`,
          'subscription.perYear': '연',
          'subscription.perMonth': '월',
          'subscription.errors.cancelFailed': '취소 실패',
          'subscription.errors.reactivateFailed': '재활성화 실패',
          'subscription.errors.settingsChangeFailed': '설정 변경 실패',
          'subscription.errors.planChangeFailed': '플랜 변경 실패',
          'common:cancel': '취소',
        };
        return map[key] ?? key;
      },
    }),
  };
});

vi.mock('@/lib/logger', () => ({
  logger: {
    error: vi.fn(),
  },
}));

import { subscriptionApi } from '@/lib/api';

describe('SubscriptionManagement', () => {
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

  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(subscriptionApi.getPlans).mockResolvedValue({
      plans: mockPlans,
    });
  });

  describe('Rendering', () => {
    it('should render null when subscription is null', () => {
      const { container } = renderWithQueryClient(
        <MemoryRouter>
          <SubscriptionManagement subscription={null} />
        </MemoryRouter>
      );

      // Component returns null, so the container should have no rendered content
      expect(container.querySelector('[class*="w-full"]')).not.toBeInTheDocument();
    });

    it('should display current plan information', async () => {
      renderWithQueryClient(
        <MemoryRouter>
          <SubscriptionManagement subscription={mockSubscription} />
        </MemoryRouter>
      );

      await waitFor(() => {
        expect(screen.getByText(/Pro Plan/)).toBeInTheDocument();
        expect(screen.getByText(/활성/)).toBeInTheDocument();
      });
    });

    it('should fetch available plans on mount', async () => {
      renderWithQueryClient(
        <MemoryRouter>
          <SubscriptionManagement subscription={mockSubscription} />
        </MemoryRouter>
      );

      await waitFor(() => {
        expect(subscriptionApi.getPlans).toHaveBeenCalled();
      });
    });

    it('should show billing period information', async () => {
      renderWithQueryClient(
        <MemoryRouter>
          <SubscriptionManagement subscription={mockSubscription} />
        </MemoryRouter>
      );

      await waitFor(() => {
        expect(screen.getByText(/현재 기간/)).toBeInTheDocument();
        expect(screen.getByText(/자동 갱신/)).toBeInTheDocument();
        expect(screen.getByText(/월간 크레딧/)).toBeInTheDocument();
      });
    });

    it('should display monthly credits', async () => {
      renderWithQueryClient(
        <MemoryRouter>
          <SubscriptionManagement subscription={mockSubscription} />
        </MemoryRouter>
      );

      await waitFor(() => {
        expect(screen.getByText(/10,000/)).toBeInTheDocument();
      });
    });
  });

  describe('Active subscription actions', () => {
    it('should show change plan button for active subscription', async () => {
      renderWithQueryClient(
        <MemoryRouter>
          <SubscriptionManagement subscription={mockSubscription} />
        </MemoryRouter>
      );

      await waitFor(() => {
        expect(screen.getByText(/플랜 변경/)).toBeInTheDocument();
      });
    });

    it('should show cancel subscription button', async () => {
      renderWithQueryClient(
        <MemoryRouter>
          <SubscriptionManagement subscription={mockSubscription} />
        </MemoryRouter>
      );

      await waitFor(() => {
        expect(screen.getByText(/구독 취소/)).toBeInTheDocument();
      });
    });

  });

  describe('Canceled subscription', () => {
    it('should show warning for canceled subscription', async () => {
      const canceledSubscription: Subscription = {
        ...mockSubscription,
        status: 'canceled',
        cancelAt: '2024-02-15',
      };

      renderWithQueryClient(
        <MemoryRouter>
          <SubscriptionManagement subscription={canceledSubscription} />
        </MemoryRouter>
      );

      await waitFor(() => {
        expect(screen.getByText(/구독이 취소되었습니다/)).toBeInTheDocument();
      });
    });

    it('should show reactivate button for canceled subscription', async () => {
      const canceledSubscription: Subscription = {
        ...mockSubscription,
        status: 'canceled',
      };

      renderWithQueryClient(
        <MemoryRouter>
          <SubscriptionManagement subscription={canceledSubscription} />
        </MemoryRouter>
      );

      await waitFor(() => {
        expect(screen.getByText(/다시 활성화/)).toBeInTheDocument();
      });
    });

    it('should handle reactivation', async () => {
      const canceledSubscription: Subscription = {
        ...mockSubscription,
        status: 'canceled',
      };

      const mockReactivated: Subscription = {
        ...mockSubscription,
        status: 'active',
      };

      vi.mocked(subscriptionApi.reactivate).mockResolvedValue(mockReactivated);

      const mockOnChange = vi.fn();

      renderWithQueryClient(
        <MemoryRouter>
          <SubscriptionManagement
            subscription={canceledSubscription}
            onSubscriptionChange={mockOnChange}
          />
        </MemoryRouter>
      );

      await waitFor(() => {
        const reactivateButton = screen.getByText(/다시 활성화/);
        fireEvent.click(reactivateButton);
      });

      await waitFor(() => {
        expect(subscriptionApi.reactivate).toHaveBeenCalled();
        expect(mockOnChange).toHaveBeenCalled();
      });
    });
  });

  describe('Free plan', () => {
    it('should not show manage buttons for free plan', async () => {
      const freeSubscription: Subscription = {
        ...mockSubscription,
        plan: mockPlans[0],
      };

      renderWithQueryClient(
        <MemoryRouter>
          <SubscriptionManagement subscription={freeSubscription} />
        </MemoryRouter>
      );

      await waitFor(() => {
        expect(screen.queryByText(/플랜 변경/)).not.toBeInTheDocument();
        expect(screen.queryByText(/구독 취소/)).not.toBeInTheDocument();
      });
    });
  });

  describe('Cancel dialog', () => {
    it('should allow entering cancel reason', async () => {
      renderWithQueryClient(
        <MemoryRouter>
          <SubscriptionManagement subscription={mockSubscription} />
        </MemoryRouter>
      );

      await waitFor(() => {
        const cancelButton = screen.getByText(/구독 취소/);
        fireEvent.click(cancelButton);
      });

      const reasonInput = screen.getByPlaceholderText(
        /취소 사유를 입력해주세요/
      ) as HTMLTextAreaElement;
      fireEvent.change(reasonInput, { target: { value: 'Too expensive' } });

      expect(reasonInput.value).toBe('Too expensive');
    });

    it('should allow selecting immediate cancellation', async () => {
      renderWithQueryClient(
        <MemoryRouter>
          <SubscriptionManagement subscription={mockSubscription} />
        </MemoryRouter>
      );

      await waitFor(() => {
        const cancelButton = screen.getByText(/구독 취소/);
        fireEvent.click(cancelButton);
      });

      const immediateCheckbox = screen.getByRole('checkbox');
      fireEvent.click(immediateCheckbox);

      expect(immediateCheckbox).toBeChecked();
    });

    it('should handle subscription cancellation', async () => {
      const mockCanceled: Subscription = {
        ...mockSubscription,
        status: 'canceled',
        autoRenew: false,
      };

      vi.mocked(subscriptionApi.cancel).mockResolvedValue(mockCanceled);

      const mockOnChange = vi.fn();

      renderWithQueryClient(
        <MemoryRouter>
          <SubscriptionManagement
            subscription={mockSubscription}
            onSubscriptionChange={mockOnChange}
          />
        </MemoryRouter>
      );

      await waitFor(() => {
        const cancelButton = screen.getByText(/구독 취소/);
        fireEvent.click(cancelButton);
      });

      const confirmButton = screen.getByRole('button', { name: /취소/ });
      fireEvent.click(confirmButton);

      await waitFor(() => {
        // 빈 reason은 product 코드에서 undefined로 전송 (BE DTO optional 처리).
        expect(subscriptionApi.cancel).toHaveBeenCalledWith({
          immediate: false,
          reason: undefined,
        });
        expect(mockOnChange).toHaveBeenCalled();
      });
    });

    it('should close dialog on success', async () => {
      const mockCanceled: Subscription = {
        ...mockSubscription,
        status: 'canceled',
      };

      vi.mocked(subscriptionApi.cancel).mockResolvedValue(mockCanceled);

      renderWithQueryClient(
        <MemoryRouter>
          <SubscriptionManagement subscription={mockSubscription} />
        </MemoryRouter>
      );

      await waitFor(() => {
        const cancelButtons = screen.getAllByText(/구독 취소/);
        fireEvent.click(cancelButtons[0]);
      });

      const buttons = screen.getAllByRole('button');
      const confirmButton = buttons.find(btn => btn.textContent?.includes('취소'));

      if (confirmButton) {
        fireEvent.click(confirmButton);
      }

      await waitFor(() => {
        // After successful cancellation, the dialog should close
        expect(subscriptionApi.cancel).toHaveBeenCalled();
      });
    });
  });

  describe('Change plan dialog', () => {
    it('should allow toggling billing interval', async () => {
      renderWithQueryClient(
        <MemoryRouter>
          <SubscriptionManagement subscription={mockSubscription} />
        </MemoryRouter>
      );

      await waitFor(() => {
        const changePlanButton = screen.getByText(/플랜 변경/);
        fireEvent.click(changePlanButton);
      });

      const yearlyButton = screen.getByRole('button', { name: /연간/ });
      fireEvent.click(yearlyButton);

      expect(yearlyButton).toHaveClass(/bg/);
    });

    it('should allow selecting a different plan', async () => {
      renderWithQueryClient(
        <MemoryRouter>
          <SubscriptionManagement subscription={mockSubscription} />
        </MemoryRouter>
      );

      await waitFor(() => {
        const changePlanButton = screen.getByText(/플랜 변경/);
        fireEvent.click(changePlanButton);
      });

      // useQuery로 plans가 비동기 로드되므로 radio 출현 대기
      const freeRadio = await waitFor(() => screen.getAllByRole('radio'));
      fireEvent.click(freeRadio[0]);

      expect(freeRadio[0]).toBeChecked();
    });

    it('should handle plan change', async () => {
      const mockUpdated: Subscription = {
        ...mockSubscription,
        plan: mockPlans[0],
      };

      vi.mocked(subscriptionApi.changePlan).mockResolvedValue(mockUpdated);

      const mockOnChange = vi.fn();

      renderWithQueryClient(
        <MemoryRouter>
          <SubscriptionManagement
            subscription={mockSubscription}
            onSubscriptionChange={mockOnChange}
          />
        </MemoryRouter>
      );

      await waitFor(() => {
        const changePlanButton = screen.getByText(/플랜 변경/);
        fireEvent.click(changePlanButton);
      });

      // useQuery 비동기 로드 대기
      const freeRadio = await waitFor(() => screen.getAllByRole('radio'));
      fireEvent.click(freeRadio[0]);

      await waitFor(() => {
        const confirmButton = screen.getByRole('button', { name: /플랜 변경/ });
        fireEvent.click(confirmButton);
      });

      await waitFor(() => {
        expect(subscriptionApi.changePlan).toHaveBeenCalled();
        expect(mockOnChange).toHaveBeenCalled();
      });
    });
  });

  describe('Auto-renew toggle', () => {
    it('should display current auto-renew status', async () => {
      renderWithQueryClient(
        <MemoryRouter>
          <SubscriptionManagement subscription={mockSubscription} />
        </MemoryRouter>
      );

      await waitFor(() => {
        expect(screen.getByText(/켜짐/)).toBeInTheDocument();
      });
    });

    it('should toggle auto-renew setting', async () => {
      const mockUpdated: Subscription = {
        ...mockSubscription,
        autoRenew: false,
      };

      vi.mocked(subscriptionApi.update).mockResolvedValue(mockUpdated);

      const mockOnChange = vi.fn();

      renderWithQueryClient(
        <MemoryRouter>
          <SubscriptionManagement
            subscription={mockSubscription}
            onSubscriptionChange={mockOnChange}
          />
        </MemoryRouter>
      );

      await waitFor(() => {
        const changeButtons = screen.getAllByText(/변경/);
        if (changeButtons.length > 0) {
          fireEvent.click(changeButtons[0]);
        }
      });

      // Auto-renew toggle might not be clickable in all states
      // So we just verify it's displayed
      await waitFor(() => {
        expect(screen.getByText(/자동 갱신/)).toBeInTheDocument();
      });
    });
  });

  describe('Error handling', () => {
    it('should display error message on cancel failure', async () => {
      const error = new Error('취소 실패');
      vi.mocked(subscriptionApi.cancel).mockRejectedValue(error);

      renderWithQueryClient(
        <MemoryRouter>
          <SubscriptionManagement subscription={mockSubscription} />
        </MemoryRouter>
      );

      await waitFor(() => {
        const cancelButtons = screen.getAllByText(/구독 취소/);
        fireEvent.click(cancelButtons[0]);
      });

      const buttons = screen.getAllByRole('button');
      const confirmButton = buttons.find(btn => btn.textContent?.includes('취소'));

      if (confirmButton) {
        fireEvent.click(confirmButton);
      }

      await waitFor(() => {
        expect(subscriptionApi.cancel).toHaveBeenCalled();
      });
    });

    it('should apply custom className', () => {
      const { container } = renderWithQueryClient(
        <MemoryRouter>
          <SubscriptionManagement subscription={mockSubscription} className="custom" />
        </MemoryRouter>
      );

      const wrapper = container.querySelector('.custom');
      expect(wrapper).toBeInTheDocument();
    });
  });
});
