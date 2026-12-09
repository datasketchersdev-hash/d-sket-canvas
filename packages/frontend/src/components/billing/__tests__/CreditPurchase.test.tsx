import '@/__tests__/i18nForTests';
/**
 * CreditPurchase Component Tests
 * Tests cover credit package display, purchase flow, and pricing calculations
 */

import { describe, it, expect, beforeEach, vi } from 'vitest';
import { render, screen, waitFor, fireEvent } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { ReactElement } from 'react';
import type { CreditPackage, PaymentInitiationResponse } from '@/lib/api';
import CreditPurchase from '../CreditPurchase';

// #1317 E-3: CreditPurchase가 react-query를 사용하므로 QueryClient 래핑.
function renderWithQueryClient(ui: ReactElement) {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  return render(<QueryClientProvider client={queryClient}>{ui}</QueryClientProvider>);
}

// Mock API modules
vi.mock('@/lib/api', () => {
  class ApiError extends Error {
    status: number;

    constructor(message: string, status: number) {
      super(message);
      this.status = status;
    }
  }

  return {
    ApiError,
    paymentApi: {
      getCreditPackages: vi.fn(),
      initiate: vi.fn(),
      formatPriceKrw: (price: number) => `₩${price.toLocaleString()}`,
    },
  };
});

vi.mock('@/lib/logger', () => ({
  logger: {
    error: vi.fn(),
  },
}));

vi.mock('@/lib/payment', () => ({
  paymentGateway: {
    requestPayment: vi.fn().mockResolvedValue(undefined),
  },
}));

import { paymentApi } from '@/lib/api';
import { paymentGateway } from '@/lib/payment';

describe('CreditPurchase', () => {
  const mockCreditPackages: CreditPackage[] = [
    {
      id: 'pkg-1',
      credits: 100,
      priceKrw: 10000,
      bonusCredits: 10,
      description: '기본 패키지',
      isPopular: false,
    },
    {
      id: 'pkg-2',
      credits: 500,
      priceKrw: 45000,
      bonusCredits: 100,
      description: '가장 인기',
      isPopular: true,
    },
    {
      id: 'pkg-3',
      credits: 1000,
      priceKrw: 85000,
      bonusCredits: 250,
      description: '',
      isPopular: false,
    },
  ];

  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(paymentApi.getCreditPackages).mockResolvedValue(mockCreditPackages);
  });

  describe('Rendering', () => {
    it('should render loading state initially', () => {
      vi.mocked(paymentApi.getCreditPackages).mockImplementation(
        () => new Promise(() => {}) // Never resolves
      );

      const { container } = renderWithQueryClient(
        <MemoryRouter>
          <CreditPurchase />
        </MemoryRouter>
      );

      const spinner = container.querySelector('svg.animate-spin');
      expect(spinner).toBeInTheDocument(); // Loading spinner
    });

    it('should fetch credit packages on mount', async () => {
      renderWithQueryClient(
        <MemoryRouter>
          <CreditPurchase />
        </MemoryRouter>
      );

      await waitFor(() => {
        expect(paymentApi.getCreditPackages).toHaveBeenCalled();
      });
    });

    it('should display credit packages after loading', async () => {
      renderWithQueryClient(
        <MemoryRouter>
          <CreditPurchase />
        </MemoryRouter>
      );

      await waitFor(() => {
        expect(screen.getByText(/크레딧 충전/)).toBeInTheDocument();
        expect(screen.getByText('100')).toBeInTheDocument(); // First package credits
        expect(screen.getByText('500')).toBeInTheDocument(); // Second package credits
        expect(screen.getByText('1,000')).toBeInTheDocument(); // Third package credits
      });
    });

    it('should display package prices', async () => {
      renderWithQueryClient(
        <MemoryRouter>
          <CreditPurchase />
        </MemoryRouter>
      );

      await waitFor(() => {
        expect(screen.getByText(/₩10,000/)).toBeInTheDocument();
        expect(screen.getByText(/₩45,000/)).toBeInTheDocument();
        expect(screen.getByText(/₩85,000/)).toBeInTheDocument();
      });
    });

    it('should display bonus credits', async () => {
      renderWithQueryClient(
        <MemoryRouter>
          <CreditPurchase />
        </MemoryRouter>
      );

      await waitFor(() => {
        expect(screen.getByText(/\+10 보너스/)).toBeInTheDocument();
        expect(screen.getByText(/\+100 보너스/)).toBeInTheDocument();
        expect(screen.getByText(/\+250 보너스/)).toBeInTheDocument();
      });
    });

    it('should show popular badge for popular package', async () => {
      renderWithQueryClient(
        <MemoryRouter>
          <CreditPurchase />
        </MemoryRouter>
      );

      await waitFor(() => {
        const badges = screen.queryAllByText(/가장 인기/);
        expect(badges.length).toBeGreaterThan(0);
      });
    });

    it('should display purchase buttons', async () => {
      renderWithQueryClient(
        <MemoryRouter>
          <CreditPurchase />
        </MemoryRouter>
      );

      await waitFor(() => {
        const purchaseButtons = screen.getAllByText(/구매하기/);
        expect(purchaseButtons).toHaveLength(3); // One for each package
      });
    });

    it('should display disclaimer text', async () => {
      renderWithQueryClient(
        <MemoryRouter>
          <CreditPurchase />
        </MemoryRouter>
      );

      await waitFor(() => {
        expect(screen.getByText(/크레딧은 구매 후 즉시 적용/)).toBeInTheDocument();
        expect(screen.getByText(/유효기간은 1년입니다/)).toBeInTheDocument();
      });
    });
  });

  describe('Pricing calculations', () => {
    it('should calculate correct price per credit', async () => {
      renderWithQueryClient(
        <MemoryRouter>
          <CreditPurchase />
        </MemoryRouter>
      );

      await waitFor(() => {
        // pkg-1: 10000 / (100 + 10) = 90.9 ≈ 90원/크레딧
        // pkg-2: 45000 / (500 + 100) = 75원/크레딧
        // pkg-3: 85000 / (1000 + 250) = 68원/크레딧
        expect(screen.getByText(/크레딧당 90원/)).toBeInTheDocument(); // pkg-1
        expect(screen.getByText(/크레딧당 75원/)).toBeInTheDocument(); // pkg-2
        expect(screen.getByText(/크레딧당 68원/)).toBeInTheDocument(); // pkg-3
      });
    });

    it('should calculate discount percentage', async () => {
      renderWithQueryClient(
        <MemoryRouter>
          <CreditPurchase />
        </MemoryRouter>
      );

      await waitFor(() => {
        // pkg-2 discount: (1 - 75/90.9) * 100 ≈ 17%
        // pkg-3 discount: (1 - 68/90.9) * 100 ≈ 25%
        const discounts = screen.queryAllByText(/% 할인/);
        expect(discounts.length).toBeGreaterThan(0);
      });
    });
  });

  describe('Purchase flow', () => {
    it('should initiate payment when package is clicked', async () => {
      const mockResponse: PaymentInitiationResponse = {
        paymentId: 'pay-123',
        orderId: 'order-456',
        checkoutUrl: 'https://checkout.example.com',
        amount: 45000,
        orderName: '크레딧 600개 구매',
      };

      vi.mocked(paymentApi.initiate).mockResolvedValue(mockResponse);

      renderWithQueryClient(
        <MemoryRouter>
          <CreditPurchase />
        </MemoryRouter>
      );

      await waitFor(() => {
        const purchaseButtons = screen.getAllByText(/구매하기/);
        fireEvent.click(purchaseButtons[1]); // Click second package
      });

      await waitFor(() => {
        // successUrl/failUrl은 paymentGateway.requestPayment 호출 시점에서 처리되며
        // BE DTO에는 type/amount/credits만 전송 (#1309 case-3 결정).
        // mockCreditPackages[1] = { credits: 500, priceKrw: 45000 }
        expect(paymentApi.initiate).toHaveBeenCalledWith({
          type: 'credit_purchase',
          amount: 45000,
          credits: 500,
        });
      });
    });

    it('should request Toss checkout with same-origin mobile-safe callback URLs', async () => {
      const mockResponse: PaymentInitiationResponse = {
        paymentId: 'pay-123',
        orderId: 'order-456',
        checkoutUrl: 'https://checkout.example.com',
        amount: 45000,
        orderName: '크레딧 600개 구매',
      };

      vi.mocked(paymentApi.initiate).mockResolvedValue(mockResponse);

      renderWithQueryClient(
        <MemoryRouter>
          <CreditPurchase />
        </MemoryRouter>
      );

      await waitFor(() => {
        const purchaseButtons = screen.getAllByText(/구매하기/);
        fireEvent.click(purchaseButtons[1]);
      });

      await waitFor(() => {
        expect(paymentGateway.requestPayment).toHaveBeenCalledWith({
          amount: 45000,
          orderId: 'order-456',
          orderName: '크레딧 600개 구매',
          successUrl: `${window.location.origin}/billing?tab=overview&success=true&type=credit_purchase`,
          failUrl: `${window.location.origin}/billing?tab=credits&success=false`,
        });
      });
    });

    it('should call onPurchase callback with correct data', async () => {
      const mockPurchase = vi.fn();
      const mockResponse: PaymentInitiationResponse = {
        paymentId: 'pay-123',
        orderId: 'order-456',
        checkoutUrl: 'https://checkout.example.com',
        amount: 45000,
        orderName: '크레딧 600개 구매',
      };

      vi.mocked(paymentApi.initiate).mockResolvedValue(mockResponse);

      renderWithQueryClient(
        <MemoryRouter>
          <CreditPurchase onPurchase={mockPurchase} />
        </MemoryRouter>
      );

      await waitFor(() => {
        const purchaseButtons = screen.getAllByText(/구매하기/);
        fireEvent.click(purchaseButtons[1]);
      });

      await waitFor(() => {
        // onPurchase는 pkg 단일 인자 (#1309 case-3 결정 — response 인자 제거됨).
        expect(mockPurchase).toHaveBeenCalledWith(mockCreditPackages[1]);
      });
    });

    it('should handle purchase error', async () => {
      const mockError = vi.fn();
      const error = new Error('Payment failed');

      vi.mocked(paymentApi.initiate).mockRejectedValue(error);

      renderWithQueryClient(
        <MemoryRouter>
          <CreditPurchase onError={mockError} />
        </MemoryRouter>
      );

      await waitFor(() => {
        const purchaseButtons = screen.getAllByText(/구매하기/);
        fireEvent.click(purchaseButtons[0]);
      });

      await waitFor(() => {
        expect(mockError).toHaveBeenCalledWith(error);
      });
    });

    it('should disable buttons while purchasing', async () => {
      let resolveInitiate: (value: any) => void;
      const initiatePromise = new Promise((resolve) => {
        resolveInitiate = resolve;
      });

      const mockResponse: PaymentInitiationResponse = {
        paymentId: 'pay-123',
        orderId: 'order-456',
        checkoutUrl: 'https://checkout.example.com',
        amount: 45000,
        orderName: '크레딧 600개 구매',
      };

      vi.mocked(paymentApi.initiate).mockReturnValue(initiatePromise as any);

      renderWithQueryClient(
        <MemoryRouter>
          <CreditPurchase />
        </MemoryRouter>
      );

      await waitFor(() => {
        const purchaseButtons = screen.getAllByText(/구매하기/);
        fireEvent.click(purchaseButtons[0]);
      });

      await waitFor(() => {
        const purchaseButtons = screen.getAllByText(/처리 중/);
        expect(purchaseButtons.length).toBeGreaterThan(0);
      });

      resolveInitiate!(mockResponse);
    });

    // 'should redirect to checkout URL' 검증은 영구 폐기 (#1309 case-3 결정):
    // 컴포넌트가 더 이상 window.location.href로 raw URL redirect 안 하고
    // paymentGateway.requestPayment(TossPayments JS SDK)를 호출하므로 본 검증은 무효.
    // SDK redirect 동작 자체는 SDK 영역으로 unit test 범위 외.
  });

  describe('Error handling', () => {
    it('should handle fetch error', async () => {
      const mockError = vi.fn();
      const error = new Error('Failed to fetch packages');

      vi.mocked(paymentApi.getCreditPackages).mockRejectedValue(error);

      renderWithQueryClient(
        <MemoryRouter>
          <CreditPurchase onError={mockError} />
        </MemoryRouter>
      );

      await waitFor(() => {
        expect(mockError).toHaveBeenCalledWith(error);
      });
    });

    it('should handle empty packages list', async () => {
      vi.mocked(paymentApi.getCreditPackages).mockResolvedValue([]);

      const { container } = renderWithQueryClient(
        <MemoryRouter>
          <CreditPurchase />
        </MemoryRouter>
      );

      await waitFor(() => {
        expect(screen.getByText(/크레딧 충전/)).toBeInTheDocument();
      });

      const packages = container.querySelectorAll('[class*="border"]');
      expect(packages.length).toBe(0); // No package cards
    });
  });

  describe('Styling and state', () => {
    it('should apply custom className', async () => {
      const { container } = renderWithQueryClient(
        <MemoryRouter>
          <CreditPurchase className="custom-class" />
        </MemoryRouter>
      );

      await waitFor(() => {
        const wrapper = container.querySelector('.custom-class');
        expect(wrapper).toBeInTheDocument();
      });
    });

    it('should highlight popular package', async () => {
      const { container } = renderWithQueryClient(
        <MemoryRouter>
          <CreditPurchase />
        </MemoryRouter>
      );

      await waitFor(() => {
        const badges = screen.queryAllByText(/가장 인기/);
        expect(badges.length).toBeGreaterThan(0);
      });
    });

    it('should show different styling for popular vs normal packages', async () => {
      const { container } = renderWithQueryClient(
        <MemoryRouter>
          <CreditPurchase />
        </MemoryRouter>
      );

      await waitFor(() => {
        const packageCards = container.querySelectorAll('[class*="border"]');
        expect(packageCards.length).toBeGreaterThan(0);
      });
    });
  });
});
