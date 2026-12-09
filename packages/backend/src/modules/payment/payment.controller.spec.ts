import { Test, TestingModule } from '@nestjs/testing';
import { BadRequestException, UnauthorizedException } from '@nestjs/common';
import { PaymentController } from './payment.controller';
import { PaymentService } from './payment.service';
import { TossPaymentsService } from './tosspayments.service';
import { PaymentType, PaymentStatus } from '../../entities';
import { CREDIT_PACKAGES } from './dto';
import { Request } from 'express';

describe('PaymentController', () => {
  let controller: PaymentController;
  let paymentService: jest.Mocked<PaymentService>;
  let tossPaymentsService: jest.Mocked<TossPaymentsService>;

  const mockUser = {
    id: 'user-123',
    email: 'test@example.com',
    name: 'Test User',
  };

  const mockPaymentDto = {
    id: 'payment-123',
    userId: 'user-123',
    type: PaymentType.CREDIT_PURCHASE,
    status: PaymentStatus.COMPLETED,
    amount: 9900,
    currency: 'KRW',
    refundedAmount: 0,
    description: 'Credit purchase: 100 credits',
    gateway: 'tosspayments',
    createdAt: new Date(),
  };

  beforeEach(async () => {
    const mockPaymentService = {
      getCreditPackages: jest.fn().mockReturnValue(CREDIT_PACKAGES),
      getClientKey: jest.fn().mockReturnValue('test_client_key'),
      initiatePayment: jest.fn(),
      verifyPayment: jest.fn(),
      refundPayment: jest.fn(),
      getBillingSummary: jest.fn(),
      listPayments: jest.fn(),
      getPayment: jest.fn(),
      handleWebhook: jest.fn(),
    };

    const mockTossPaymentsService = {
      getClientKey: jest.fn().mockReturnValue('test_client_key'),
      generateCheckoutUrl: jest.fn(),
      confirmPayment: jest.fn(),
      getPayment: jest.fn(),
      cancelPayment: jest.fn(),
      validateWebhookSignature: jest.fn(),
    };

    const module: TestingModule = await Test.createTestingModule({
      controllers: [PaymentController],
      providers: [
        { provide: PaymentService, useValue: mockPaymentService },
        { provide: TossPaymentsService, useValue: mockTossPaymentsService },
      ],
    }).compile();

    controller = module.get<PaymentController>(PaymentController);
    paymentService = module.get(PaymentService) as jest.Mocked<PaymentService>;
    tossPaymentsService = module.get(TossPaymentsService) as jest.Mocked<TossPaymentsService>;
  });

  it('should be defined', () => {
    expect(controller).toBeDefined();
  });

  describe('getCreditPackages', () => {
    it('should return all available credit packages', () => {
      const result = controller.getCreditPackages();

      expect(result).toEqual(CREDIT_PACKAGES);
      expect(result.length).toBeGreaterThan(0);
      expect(paymentService.getCreditPackages).toHaveBeenCalled();
    });

    it('should have correct package structure', () => {
      const packages = controller.getCreditPackages();

      packages.forEach(pkg => {
        expect(pkg).toHaveProperty('credits');
        expect(pkg).toHaveProperty('priceKrw');
        expect(typeof pkg.credits).toBe('number');
        expect(typeof pkg.priceKrw).toBe('number');
      });
    });
  });

  describe('getClientKey', () => {
    it('should return client key object', () => {
      const result = controller.getClientKey();

      expect(result).toHaveProperty('clientKey');
      expect(result.clientKey).toBe('test_client_key');
      expect(paymentService.getClientKey).toHaveBeenCalled();
    });
  });

  describe('initiatePayment', () => {
    it('should initiate payment and return checkout URL', async () => {
      const initiateDto = {
        type: PaymentType.CREDIT_PURCHASE,
        amount: 9900,
        credits: 100,
      };

      const mockInitiateResponse = {
        paymentId: 'payment-123',
        orderId: 'order-123',
        checkoutUrl: 'https://pay.tosspayments.com/widget/checkout?...',
        amount: 9900,
        orderName: 'Credit purchase: 100 credits',
      };

      paymentService.initiatePayment.mockResolvedValue(mockInitiateResponse);

      const mockRequest = {
        ip: '192.168.1.1',
        socket: { remoteAddress: '192.168.1.1' },
        headers: { 'user-agent': 'test-agent' },
      } as unknown as Request;

      const result = await controller.initiatePayment(mockUser as any, initiateDto, mockRequest);

      expect(result).toEqual(mockInitiateResponse);
      expect(paymentService.initiatePayment).toHaveBeenCalledWith(
        mockUser.id,
        initiateDto,
        expect.any(String),
        expect.any(String),
      );
    });

    it('should extract IP address from request', async () => {
      const initiateDto = {
        type: PaymentType.CREDIT_PURCHASE,
        amount: 9900,
        credits: 100,
      };

      paymentService.initiatePayment.mockResolvedValue({
        paymentId: 'payment-123',
        orderId: 'order-123',
        checkoutUrl: 'https://checkout.url',
        amount: 9900,
        orderName: 'Test Order',
      });

      const mockRequest = {
        ip: '10.0.0.1',
        headers: { 'user-agent': 'Mozilla/5.0' },
      } as unknown as Request;

      await controller.initiatePayment(mockUser as any, initiateDto, mockRequest);

      expect(paymentService.initiatePayment).toHaveBeenCalledWith(
        expect.any(String),
        expect.any(Object),
        '10.0.0.1',
        expect.any(String),
      );
    });

    it('should handle missing user agent', async () => {
      const initiateDto = {
        type: PaymentType.CREDIT_PURCHASE,
        amount: 9900,
        credits: 100,
      };

      paymentService.initiatePayment.mockResolvedValue({
        paymentId: 'payment-123',
        orderId: 'order-123',
        checkoutUrl: 'https://checkout.url',
        amount: 9900,
        orderName: 'Test Order',
      });

      const mockRequest = {
        ip: '192.168.1.1',
        headers: {},
      } as unknown as Request;

      const result = await controller.initiatePayment(mockUser as any, initiateDto, mockRequest);

      expect(result).toBeDefined();
      expect(paymentService.initiatePayment).toHaveBeenCalled();
    });
  });

  describe('verifyPayment', () => {
    it('should verify payment successfully', async () => {
      const verifyDto = {
        paymentKey: 'payment_key_123',
        orderId: 'order_123',
        amount: 9900,
      };

      const mockVerifyResponse = {
        payment: mockPaymentDto,
        success: true,
        creditsAdded: 100,
      };

      paymentService.verifyPayment.mockResolvedValue(mockVerifyResponse);

      const result = await controller.verifyPayment(mockUser as any, verifyDto);

      expect(result).toEqual(mockVerifyResponse);
      expect(result.success).toBe(true);
      expect(paymentService.verifyPayment).toHaveBeenCalledWith(verifyDto, mockUser.id);
    });

    it('should return credits added in response', async () => {
      const verifyDto = {
        paymentKey: 'payment_key_123',
        orderId: 'order_123',
        amount: 9900,
      };

      const mockVerifyResponse = {
        payment: mockPaymentDto,
        success: true,
        creditsAdded: 100,
      };

      paymentService.verifyPayment.mockResolvedValue(mockVerifyResponse);

      const result = await controller.verifyPayment(mockUser as any, verifyDto);

      expect(result.creditsAdded).toBe(100);
    });
  });

  describe('refundPayment', () => {
    it('should process refund request', async () => {
      const refundDto = {
        paymentId: 'payment-123',
        reason: 'Customer request',
      };

      const mockRefundedPayment = {
        ...mockPaymentDto,
        status: PaymentStatus.REFUNDED,
        refundedAmount: 9900,
      };

      paymentService.refundPayment.mockResolvedValue(mockRefundedPayment);

      const result = await controller.refundPayment(mockUser as any, refundDto);

      expect(result).toEqual(mockRefundedPayment);
      expect(result.status).toBe(PaymentStatus.REFUNDED);
      expect(paymentService.refundPayment).toHaveBeenCalledWith(mockUser.id, refundDto, false);
    });

    it('should pass isAdmin as false for regular users', async () => {
      const refundDto = {
        paymentId: 'payment-123',
        reason: 'Customer request',
      };

      paymentService.refundPayment.mockResolvedValue(mockPaymentDto);

      await controller.refundPayment(mockUser as any, refundDto);

      // Verify that isAdmin is false
      expect(paymentService.refundPayment).toHaveBeenCalledWith(mockUser.id, refundDto, false);
    });
  });

  describe('getBillingSummary', () => {
    it('should return billing summary', async () => {
      const mockBillingSummary = {
        totalSpent: 29000,
        thisMonthSpent: 9900,
        paymentCount: 3,
        recentPayments: [mockPaymentDto],
      };

      paymentService.getBillingSummary.mockResolvedValue(mockBillingSummary);

      const result = await controller.getBillingSummary(mockUser as any);

      expect(result).toEqual(mockBillingSummary);
      expect(result).toHaveProperty('totalSpent');
      expect(result).toHaveProperty('thisMonthSpent');
      expect(result).toHaveProperty('paymentCount');
      expect(paymentService.getBillingSummary).toHaveBeenCalledWith(mockUser.id);
    });

    it('should include next billing date when subscription exists', async () => {
      const mockBillingSummary = {
        totalSpent: 29000,
        thisMonthSpent: 9900,
        paymentCount: 3,
        nextBillingDate: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000),
        nextBillingAmount: 29000,
        recentPayments: [mockPaymentDto],
      };

      paymentService.getBillingSummary.mockResolvedValue(mockBillingSummary);

      const result = await controller.getBillingSummary(mockUser as any);

      expect(result.nextBillingDate).toBeDefined();
      expect(result.nextBillingAmount).toBeDefined();
    });
  });

  describe('listPayments', () => {
    it('should list user payments with pagination', async () => {
      const query = { page: 1, limit: 10 };

      const mockPaymentList = {
        items: [mockPaymentDto],
        total: 1,
        totalAmount: 9900,
        page: 1,
        limit: 10,
        totalPages: 1,
      };

      paymentService.listPayments.mockResolvedValue(mockPaymentList);

      const result = await controller.listPayments(mockUser as any, query);

      expect(result).toEqual(mockPaymentList);
      expect(result.items).toHaveLength(1);
      expect(result.total).toBe(1);
      expect(paymentService.listPayments).toHaveBeenCalledWith(mockUser.id, query);
    });

    it('should support filtering by status', async () => {
      const query = { page: 1, status: PaymentStatus.COMPLETED };

      const mockPaymentList = {
        items: [mockPaymentDto],
        total: 1,
        totalAmount: 9900,
        page: 1,
        limit: 20,
        totalPages: 1,
      };

      paymentService.listPayments.mockResolvedValue(mockPaymentList);

      const result = await controller.listPayments(mockUser as any, query);

      expect(result.items).toHaveLength(1);
      expect(paymentService.listPayments).toHaveBeenCalledWith(mockUser.id, query);
    });

    it('should support filtering by type', async () => {
      const query = { page: 1, type: PaymentType.CREDIT_PURCHASE };

      const mockPaymentList = {
        items: [mockPaymentDto],
        total: 1,
        totalAmount: 9900,
        page: 1,
        limit: 20,
        totalPages: 1,
      };

      paymentService.listPayments.mockResolvedValue(mockPaymentList);

      const result = await controller.listPayments(mockUser as any, query);

      expect(result.items).toHaveLength(1);
      expect(paymentService.listPayments).toHaveBeenCalledWith(mockUser.id, query);
    });
  });

  describe('getPayment', () => {
    it('should return payment details', async () => {
      const paymentId = 'payment-123';

      paymentService.getPayment.mockResolvedValue(mockPaymentDto);

      const result = await controller.getPayment(mockUser as any, paymentId);

      expect(result).toEqual(mockPaymentDto);
      expect(result.id).toBe('payment-123');
      expect(paymentService.getPayment).toHaveBeenCalledWith(mockUser.id, paymentId);
    });
  });

  describe('handleWebhook', () => {
    it('should handle general payment webhook without a signature after re-querying TossPayments', async () => {
      const webhookDto = {
        eventType: 'PAYMENT_STATUS_CHANGED',
        data: { paymentKey: 'payment-key-123', orderId: 'order-123', status: 'CANCELED' },
      };

      const mockRequest = {
        rawBody: Buffer.from(JSON.stringify(webhookDto)),
      } as unknown as Request;

      tossPaymentsService.getPayment.mockResolvedValue({
        paymentKey: 'payment-key-123',
        orderId: 'order-123',
        orderName: 'Credit purchase',
        status: 'DONE',
        requestedAt: '2026-05-12T00:00:00+09:00',
        totalAmount: 9900,
        balanceAmount: 9900,
        suppliedAmount: 9000,
        vat: 900,
        method: 'CARD',
        version: '2022-11-16',
      });
      paymentService.handleWebhook.mockResolvedValue(undefined);

      const result = await controller.handleWebhook(webhookDto, undefined, undefined, mockRequest);

      expect(result.success).toBe(true);
      expect(tossPaymentsService.validateWebhookSignature).not.toHaveBeenCalled();
      expect(tossPaymentsService.getPayment).toHaveBeenCalledWith('payment-key-123');
      expect(paymentService.handleWebhook).toHaveBeenCalledWith(
        webhookDto.eventType,
        expect.objectContaining({
          paymentKey: 'payment-key-123',
          orderId: 'order-123',
          status: 'DONE',
        }),
      );
    });

    it('should reject general payment webhook without paymentKey', async () => {
      const webhookDto = {
        eventType: 'PAYMENT_STATUS_CHANGED',
        data: { orderId: 'order-123', status: 'DONE' },
      };

      await expect(
        controller.handleWebhook(webhookDto, undefined, undefined, {} as unknown as Request),
      ).rejects.toThrow(BadRequestException);

      expect(tossPaymentsService.getPayment).not.toHaveBeenCalled();
      expect(paymentService.handleWebhook).not.toHaveBeenCalled();
    });

    it('should reject signed non-general webhook with invalid signature', async () => {
      const webhookDto = {
        eventType: 'seller.changed',
        data: { entityBody: { sellerId: 'seller-123', status: 'APPROVED' } },
      };

      const mockRequest = {
        rawBody: Buffer.from(JSON.stringify(webhookDto)),
      } as unknown as Request;

      tossPaymentsService.validateWebhookSignature.mockReturnValue(false);

      await expect(
        controller.handleWebhook(
          webhookDto,
          'invalid_signature',
          '2026-05-12T00:00:00+09:00',
          mockRequest,
        ),
      ).rejects.toThrow(UnauthorizedException);

      expect(tossPaymentsService.validateWebhookSignature).toHaveBeenCalledWith(
        JSON.stringify(webhookDto),
        '2026-05-12T00:00:00+09:00',
        'invalid_signature',
      );
      expect(paymentService.handleWebhook).not.toHaveBeenCalled();
    });

    it('should handle PAYMENT_STATUS_CHANGED event', async () => {
      const webhookDto = {
        eventType: 'PAYMENT_STATUS_CHANGED',
        data: { paymentKey: 'payment-key-123', orderId: 'order-123', status: 'CANCELED' },
      };

      const mockRequest = {
        rawBody: Buffer.from(JSON.stringify(webhookDto)),
      } as unknown as Request;

      tossPaymentsService.getPayment.mockResolvedValue({
        paymentKey: 'payment-key-123',
        orderId: 'order-123',
        orderName: 'Credit purchase',
        status: 'CANCELED',
        requestedAt: '2026-05-12T00:00:00+09:00',
        totalAmount: 9900,
        balanceAmount: 0,
        suppliedAmount: 9000,
        vat: 900,
        method: 'CARD',
        version: '2022-11-16',
      });
      paymentService.handleWebhook.mockResolvedValue(undefined);

      const result = await controller.handleWebhook(webhookDto, undefined, undefined, mockRequest);

      expect(result.success).toBe(true);
      expect(paymentService.handleWebhook).toHaveBeenCalledWith(
        'PAYMENT_STATUS_CHANGED',
        expect.objectContaining({ status: 'CANCELED' }),
      );
    });

    it('should require rawBody for signed non-general webhook', async () => {
      const webhookDto = {
        eventType: 'seller.changed',
        data: { entityBody: { sellerId: 'seller-123', status: 'APPROVED' } },
      };

      const mockRequest = {} as unknown as Request;

      tossPaymentsService.validateWebhookSignature.mockReturnValue(true);
      paymentService.handleWebhook.mockResolvedValue(undefined);

      await expect(
        controller.handleWebhook(
          webhookDto,
          'valid_signature',
          '2026-05-12T00:00:00+09:00',
          mockRequest,
        ),
      ).rejects.toThrow(BadRequestException);
    });
  });
});
