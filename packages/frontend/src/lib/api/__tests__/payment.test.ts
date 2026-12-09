/**
 * Payment API Tests
 * Tests cover payment initialization, verification, refunds, and listing
 */

import '@/__tests__/i18nForTests';
import { describe, it, expect, beforeEach, vi } from 'vitest';
import {
  getCreditPackages,
  getClientKey,
  initiatePayment,
  verifyPayment,
  refundPayment,
  getPayment,
  listPayments,
  getBillingSummary,
  formatPriceKrw,
  getPaymentStatusText,
  getPaymentTypeText,
  getPaymentMethodText,
  type Payment,
  type CreditPackage,
  type PaymentInitiationResponse,
  type PaymentVerificationResponse,
  type BillingSummary,
} from '../payment';

// Mock the api client
vi.mock('../client', () => ({
  api: {
    get: vi.fn(),
    post: vi.fn(),
  },
}));

// Mock analytics
vi.mock('@/lib/analytics', () => ({
  trackPurchase: vi.fn(),
}));

// Mock i18n
vi.mock('@/lib/utils', () => ({
  getI18nLocale: () => 'ko-KR',
  cn: (...classes: any[]) => classes.filter(Boolean).join(' '),
  formatPriceKrw: (price: number) => `₩${price.toLocaleString('ko-KR')}`,
}));

import { api } from '../client';
import { trackPurchase } from '@/lib/analytics';

describe('Payment API', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe('getCreditPackages', () => {
    it('should fetch available credit packages', async () => {
      const mockPackages: CreditPackage[] = [
        {
          id: 'pkg-1',
          credits: 100,
          priceKrw: 10000,
          bonusCredits: 10,
          isPopular: false,
        },
        {
          id: 'pkg-2',
          credits: 500,
          priceKrw: 45000,
          bonusCredits: 100,
          isPopular: true,
        },
      ];

      vi.mocked(api.get).mockResolvedValue(mockPackages);

      const result = await getCreditPackages();

      expect(api.get).toHaveBeenCalledWith('/payments/credit-packages');
      expect(result).toEqual(mockPackages);
      expect(result).toHaveLength(2);
      expect(result[0].id).toBe('pkg-1');
    });

    it('should handle empty packages list', async () => {
      vi.mocked(api.get).mockResolvedValue([]);

      const result = await getCreditPackages();

      expect(result).toEqual([]);
      expect(result).toHaveLength(0);
    });

    it('should handle API errors', async () => {
      const error = new Error('API Error');
      vi.mocked(api.get).mockRejectedValue(error);

      await expect(getCreditPackages()).rejects.toThrow('API Error');
    });
  });

  describe('getClientKey', () => {
    it('should fetch TossPayments client key', async () => {
      const mockClientKey = {
        clientKey: 'test_client_key_12345',
      };

      vi.mocked(api.get).mockResolvedValue(mockClientKey);

      const result = await getClientKey();

      expect(api.get).toHaveBeenCalledWith('/payments/client-key');
      expect(result.clientKey).toBe('test_client_key_12345');
    });
  });

  describe('initiatePayment', () => {
    it('should initiate a credit purchase payment', async () => {
      const mockResponse: PaymentInitiationResponse = {
        paymentId: 'pay-123',
        orderId: 'order-456',
        checkoutUrl: 'https://checkout.toss.payments.com/pay/order-456',
        amount: 45000,
        orderName: '크레딧 500개 구매',
      };

      vi.mocked(api.post).mockResolvedValue(mockResponse);

      const result = await initiatePayment({
        type: 'credit_purchase',
        amount: 45000,
        credits: 600,
        successUrl: 'https://example.com/success',
        failUrl: 'https://example.com/fail',
      });

      expect(api.post).toHaveBeenCalledWith('/payments/initiate', {
        type: 'credit_purchase',
        amount: 45000,
        credits: 600,
        successUrl: 'https://example.com/success',
        failUrl: 'https://example.com/fail',
      });
      expect(result.paymentId).toBe('pay-123');
      expect(result.orderId).toBe('order-456');
    });

    it('should initiate a subscription payment', async () => {
      const mockResponse: PaymentInitiationResponse = {
        paymentId: 'pay-124',
        orderId: 'order-457',
        checkoutUrl: 'https://checkout.toss.payments.com/pay/order-457',
        amount: 99000,
        orderName: 'Pro 월간 구독',
      };

      vi.mocked(api.post).mockResolvedValue(mockResponse);

      const result = await initiatePayment({
        type: 'subscription',
        amount: 99000,
        subscriptionId: 'sub-789',
      });

      expect(api.post).toHaveBeenCalledWith('/payments/initiate', {
        type: 'subscription',
        amount: 99000,
        subscriptionId: 'sub-789',
      });
      expect(result.amount).toBe(99000);
    });
  });

  describe('verifyPayment', () => {
    it('should verify payment and track purchase', async () => {
      const mockVerificationResponse: PaymentVerificationResponse = {
        success: true,
        creditsAdded: 600,
        payment: {
          id: 'pay-123',
          userId: 'user-1',
          type: 'credit_purchase',
          status: 'completed',
          amount: 45000,
          currency: 'KRW',
          refundedAmount: 0,
          description: '크레딧 600개 구매',
          gateway: 'toss_payments',
          createdAt: new Date().toISOString(),
        },
      };

      vi.mocked(api.post).mockResolvedValue(mockVerificationResponse);

      const result = await verifyPayment({
        paymentKey: 'test_key_123',
        orderId: 'order-456',
        amount: 45000,
      });

      expect(api.post).toHaveBeenCalledWith('/payments/verify', {
        paymentKey: 'test_key_123',
        orderId: 'order-456',
        amount: 45000,
      });
      expect(result.success).toBe(true);
      expect(result.creditsAdded).toBe(600);
      expect(trackPurchase).toHaveBeenCalledWith({
        type: 'credits',
        amount: 45000,
      });
    });

    it('should verify subscription payment', async () => {
      const mockVerificationResponse: PaymentVerificationResponse = {
        success: true,
        payment: {
          id: 'pay-124',
          userId: 'user-1',
          type: 'subscription',
          status: 'completed',
          amount: 99000,
          currency: 'KRW',
          refundedAmount: 0,
          description: 'Pro 월간 구독',
          gateway: 'toss_payments',
          createdAt: new Date().toISOString(),
        },
      };

      vi.mocked(api.post).mockResolvedValue(mockVerificationResponse);

      const result = await verifyPayment({
        paymentKey: 'test_key_456',
        orderId: 'order-457',
        amount: 99000,
      });

      expect(result.success).toBe(true);
      expect(trackPurchase).toHaveBeenCalledWith({
        type: 'subscription',
        amount: 99000,
      });
    });

    it('should handle payment verification failure', async () => {
      const mockFailureResponse: PaymentVerificationResponse = {
        success: false,
        payment: {
          id: 'pay-125',
          userId: 'user-1',
          type: 'credit_purchase',
          status: 'failed',
          amount: 45000,
          currency: 'KRW',
          refundedAmount: 0,
          description: '실패한 거래',
          gateway: 'toss_payments',
          createdAt: new Date().toISOString(),
        },
      };

      vi.mocked(api.post).mockResolvedValue(mockFailureResponse);

      const result = await verifyPayment({
        paymentKey: 'invalid_key',
        orderId: 'order-999',
        amount: 45000,
      });

      expect(result.success).toBe(false);
      expect(trackPurchase).not.toHaveBeenCalled();
    });
  });

  describe('refundPayment', () => {
    it('should request a full refund', async () => {
      const mockRefund: Payment = {
        id: 'pay-123',
        userId: 'user-1',
        type: 'refund',
        status: 'refunded',
        amount: 45000,
        currency: 'KRW',
        refundedAmount: 45000,
        description: '전액 환불',
        gateway: 'toss_payments',
        refundedAt: new Date().toISOString(),
        createdAt: new Date().toISOString(),
      };

      vi.mocked(api.post).mockResolvedValue(mockRefund);

      const result = await refundPayment({
        paymentId: 'pay-123',
        reason: 'Customer request',
      });

      expect(api.post).toHaveBeenCalledWith('/payments/refund', {
        paymentId: 'pay-123',
        reason: 'Customer request',
      });
      expect(result.status).toBe('refunded');
      expect(result.refundedAmount).toBe(45000);
    });

    it('should request a partial refund', async () => {
      const mockRefund: Payment = {
        id: 'pay-123',
        userId: 'user-1',
        type: 'refund',
        status: 'refunded',
        amount: 45000,
        currency: 'KRW',
        refundedAmount: 22500,
        description: '부분 환불',
        gateway: 'toss_payments',
        refundedAt: new Date().toISOString(),
        createdAt: new Date().toISOString(),
      };

      vi.mocked(api.post).mockResolvedValue(mockRefund);

      const result = await refundPayment({
        paymentId: 'pay-123',
        amount: 22500,
        reason: 'Partial refund requested',
      });

      expect(api.post).toHaveBeenCalledWith('/payments/refund', {
        paymentId: 'pay-123',
        amount: 22500,
        reason: 'Partial refund requested',
      });
      expect(result.refundedAmount).toBe(22500);
    });
  });

  describe('getPayment', () => {
    it('should fetch payment details by ID', async () => {
      const mockPayment: Payment = {
        id: 'pay-123',
        userId: 'user-1',
        type: 'credit_purchase',
        status: 'completed',
        method: 'card',
        amount: 45000,
        currency: 'KRW',
        refundedAmount: 0,
        description: '크레딧 600개',
        externalPaymentId: 'toss_pay_123456',
        receiptUrl: 'https://receipts.example.com/pay-123',
        gateway: 'toss_payments',
        completedAt: new Date().toISOString(),
        createdAt: new Date().toISOString(),
      };

      vi.mocked(api.get).mockResolvedValue(mockPayment);

      const result = await getPayment('pay-123');

      expect(api.get).toHaveBeenCalledWith('/payments/pay-123');
      expect(result.id).toBe('pay-123');
      expect(result.status).toBe('completed');
    });
  });

  describe('listPayments', () => {
    it('should list all payments without filters', async () => {
      const mockPayments = {
        items: [
          {
            id: 'pay-1',
            userId: 'user-1',
            type: 'credit_purchase',
            status: 'completed',
            amount: 45000,
            currency: 'KRW',
            refundedAmount: 0,
            description: 'Credit purchase',
            gateway: 'toss_payments',
            createdAt: new Date().toISOString(),
          },
          {
            id: 'pay-2',
            userId: 'user-1',
            type: 'subscription',
            status: 'completed',
            amount: 99000,
            currency: 'KRW',
            refundedAmount: 0,
            description: 'Pro subscription',
            gateway: 'toss_payments',
            createdAt: new Date().toISOString(),
          },
        ],
        total: 2,
        totalAmount: 144000,
        page: 1,
        limit: 10,
        totalPages: 1,
      };

      vi.mocked(api.get).mockResolvedValue(mockPayments);

      const result = await listPayments();

      expect(api.get).toHaveBeenCalledWith('/payments');
      expect(result.items).toHaveLength(2);
      expect(result.total).toBe(2);
      expect(result.totalAmount).toBe(144000);
    });

    it('should list payments with filters', async () => {
      const mockPayments = {
        items: [
          {
            id: 'pay-1',
            userId: 'user-1',
            type: 'credit_purchase',
            status: 'completed',
            amount: 45000,
            currency: 'KRW',
            refundedAmount: 0,
            description: 'Credit purchase',
            gateway: 'toss_payments',
            createdAt: new Date().toISOString(),
          },
        ],
        total: 1,
        totalAmount: 45000,
        page: 1,
        limit: 10,
        totalPages: 1,
      };

      vi.mocked(api.get).mockResolvedValue(mockPayments);

      const result = await listPayments({
        status: 'completed',
        type: 'credit_purchase',
        page: 1,
        limit: 10,
      });

      expect(api.get).toHaveBeenCalledWith(
        '/payments?status=completed&type=credit_purchase&page=1&limit=10'
      );
      expect(result.items).toHaveLength(1);
    });

    it('should list payments with date range', async () => {
      const mockPayments = {
        items: [],
        total: 0,
        totalAmount: 0,
        page: 1,
        limit: 10,
        totalPages: 0,
      };

      vi.mocked(api.get).mockResolvedValue(mockPayments);

      const result = await listPayments({
        startDate: '2024-01-01',
        endDate: '2024-01-31',
      });

      expect(api.get).toHaveBeenCalledWith(
        '/payments?startDate=2024-01-01&endDate=2024-01-31'
      );
      expect(result.items).toHaveLength(0);
    });
  });

  describe('getBillingSummary', () => {
    it('should fetch billing summary', async () => {
      const mockSummary: BillingSummary = {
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
            description: 'Pro subscription',
            gateway: 'toss_payments',
            createdAt: new Date().toISOString(),
          },
        ],
      };

      vi.mocked(api.get).mockResolvedValue(mockSummary);

      const result = await getBillingSummary();

      expect(api.get).toHaveBeenCalledWith('/payments/billing-summary');
      expect(result.totalSpent).toBe(500000);
      expect(result.thisMonthSpent).toBe(150000);
      expect(result.paymentCount).toBe(5);
      expect(result.recentPayments).toHaveLength(1);
    });
  });

  describe('Format functions', () => {
    describe('formatPriceKrw', () => {
      it('should format price in KRW with Korean locale', () => {
        const result = formatPriceKrw(45000);
        expect(result).toMatch(/\d+/);
        expect(result).toContain('45,000');
      });

      it('should format 0 as KRW 0', () => {
        const result = formatPriceKrw(0);
        expect(result).toMatch(/\d+/);
      });

      it('should format large amounts', () => {
        const result = formatPriceKrw(1000000);
        expect(result).toContain('1,000,000');
      });
    });

    describe('getPaymentStatusText', () => {
      it('should return Korean text for payment statuses', () => {
        expect(getPaymentStatusText('pending')).toBe('대기중');
        expect(getPaymentStatusText('processing')).toBe('처리중');
        expect(getPaymentStatusText('completed')).toBe('완료');
        expect(getPaymentStatusText('failed')).toBe('실패');
        expect(getPaymentStatusText('canceled')).toBe('취소됨');
        expect(getPaymentStatusText('refunded')).toBe('환불됨');
        expect(getPaymentStatusText('disputed')).toBe('분쟁중');
      });

      it('should return original status if not found in map', () => {
        expect(getPaymentStatusText('unknown' as any)).toBe('unknown');
      });
    });

    describe('getPaymentTypeText', () => {
      it('should return Korean text for payment types', () => {
        expect(getPaymentTypeText('subscription')).toBe('구독');
        expect(getPaymentTypeText('credit_purchase')).toBe('크레딧 구매');
        expect(getPaymentTypeText('addon')).toBe('부가 서비스');
        expect(getPaymentTypeText('refund')).toBe('환불');
      });
    });

    describe('getPaymentMethodText', () => {
      it('should return Korean text for payment methods', () => {
        expect(getPaymentMethodText('card')).toBe('카드');
        expect(getPaymentMethodText('bank_transfer')).toBe('계좌이체');
        expect(getPaymentMethodText('virtual_account')).toBe('가상계좌');
        expect(getPaymentMethodText('mobile')).toBe('휴대폰결제');
        expect(getPaymentMethodText('easy_pay')).toBe('간편결제');
      });
    });
  });
});
