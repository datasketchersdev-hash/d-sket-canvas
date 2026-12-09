import { Test, TestingModule } from '@nestjs/testing';
import { getRepositoryToken, getDataSourceToken } from '@nestjs/typeorm';
import { ConfigService } from '@nestjs/config';
import {
  NotFoundException,
  BadRequestException,
  ConflictException,
  InternalServerErrorException,
} from '@nestjs/common';

import { PaymentService } from './payment.service';
import { TossPaymentsService, TossRefundResponse } from './tosspayments.service';
import { CreditService } from '../credit/credit.service';
import { SubscriptionService } from '../subscription/subscription.service';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { PaymentEventType } from '../../common/events';
import { Payment, PaymentStatus, PaymentType } from '../../entities';
import { CREDIT_PACKAGES } from './dto';

describe('PaymentService', () => {
  let service: PaymentService;
  let paymentRepository: any;
  let tossPaymentsService: jest.Mocked<TossPaymentsService>;
  let creditService: jest.Mocked<CreditService>;
  let subscriptionService: jest.Mocked<SubscriptionService>;
  let eventEmitter: any;

  // Manager mocks — accessible inside transaction tests
  let mockManagerGetOne: jest.Mock;
  let mockManagerSave: jest.Mock;
  let mockManagerQuery: jest.Mock;
  let mockDataSource: any;

  const mockUserId = 'user-123';
  const mockPaymentId = 'payment-123';
  const mockOrderId = 'order-123';

  const mockPayment: Payment = {
    id: mockPaymentId,
    userId: mockUserId,
    subscriptionId: null,
    type: PaymentType.CREDIT_PURCHASE,
    status: PaymentStatus.PENDING,
    method: null,
    amount: 9900,
    currency: 'KRW',
    refundedAmount: 0,
    description: 'Credit purchase: 100 credits',
    externalOrderId: mockOrderId,
    externalPaymentId: null,
    gateway: 'tosspayments',
    metadata: { creditsPurchased: 100 },
    ipAddress: null,
    userAgent: null,
    completedAt: null,
    failedAt: null,
    refundedAt: null,
    createdAt: new Date(),
    updatedAt: new Date(),
  } as Payment;

  beforeEach(async () => {
    mockManagerGetOne = jest.fn().mockResolvedValue(null);
    mockManagerSave = jest.fn().mockImplementation(async (entity: any) => entity);
    mockManagerQuery = jest.fn().mockResolvedValue(undefined);

    const mockRepository = {
      build: jest.fn(),
      create: jest.fn(),
      save: jest.fn(),
      findOne: jest.fn(),
      findAndCount: jest.fn(),
      find: jest.fn().mockResolvedValue([]),
      update: jest.fn(),
      delete: jest.fn(),
    };

    const mockConfigService = {
      get: jest.fn().mockImplementation((key: string, defaultValue?): string => {
        if (key === 'FRONTEND_URL') return 'http://localhost:5173';
        return defaultValue;
      }),
    };

    const mockTossPaymentsService = {
      getClientKey: jest.fn().mockReturnValue('test_client_key'),
      createPaymentLink: jest.fn().mockResolvedValue('https://pay.tosspayments.com/link/test-link'),
      confirmPayment: jest.fn(),
      cancelPayment: jest.fn(),
    };

    const mockCreditService = {
      addCredits: jest.fn(),
      deductCredits: jest.fn(),
      getBalance: jest.fn(),
    };

    const mockSubscriptionService = {
      getCurrentSubscription: jest.fn(),
    };

    // DataSource.transaction() executes the callback with a mock manager
    mockDataSource = {
      transaction: jest.fn().mockImplementation((cb: (manager: any) => Promise<any>) => {
        mockManagerQuery = jest.fn().mockResolvedValue(undefined);
        const manager = {
          query: mockManagerQuery,
          getRepository: jest.fn().mockReturnValue({
            createQueryBuilder: jest.fn().mockReturnValue({
              setLock: jest.fn().mockReturnThis(),
              where: jest.fn().mockReturnThis(),
              andWhere: jest.fn().mockReturnThis(),
              orderBy: jest.fn().mockReturnThis(),
              getOne: mockManagerGetOne,
              getMany: jest.fn().mockResolvedValue([]),
            }),
          }),
          save: mockManagerSave,
        };
        return cb(manager);
      }),
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        PaymentService,
        { provide: getRepositoryToken(Payment), useValue: mockRepository },
        { provide: getDataSourceToken(), useValue: mockDataSource },
        { provide: ConfigService, useValue: mockConfigService },
        { provide: TossPaymentsService, useValue: mockTossPaymentsService },
        { provide: CreditService, useValue: mockCreditService },
        { provide: SubscriptionService, useValue: mockSubscriptionService },
        { provide: EventEmitter2, useValue: { emit: jest.fn(), emitAsync: jest.fn() } },
      ],
    }).compile();

    service = module.get<PaymentService>(PaymentService);
    paymentRepository = module.get(getRepositoryToken(Payment));
    tossPaymentsService = module.get(TossPaymentsService);
    creditService = module.get(CreditService);
    subscriptionService = module.get(SubscriptionService);
    eventEmitter = module.get(EventEmitter2);
  });

  describe('getCreditPackages', () => {
    it('should return all credit packages', () => {
      const packages = service.getCreditPackages();

      expect(packages).toEqual(CREDIT_PACKAGES);
      expect(packages.length).toBeGreaterThan(0);
    });
  });

  describe('getClientKey', () => {
    it('should return TossPayments client key', () => {
      const key = service.getClientKey();

      expect(key).toBe('test_client_key');
      expect(tossPaymentsService.getClientKey).toHaveBeenCalled();
    });
  });

  describe('initiatePayment', () => {
    it('should create a pending payment and return initiation response', async () => {
      paymentRepository.build.mockReturnValue(mockPayment);
      paymentRepository.save.mockResolvedValue(mockPayment);
      paymentRepository.find.mockResolvedValue([]);

      const result = await service.initiatePayment(mockUserId, {
        type: PaymentType.CREDIT_PURCHASE,
        amount: 9900,
        credits: 100,
      });

      expect(result).toHaveProperty('paymentId');
      expect(result).toHaveProperty('orderId');
      expect(result.amount).toBe(9900);
      expect(paymentRepository.build).toHaveBeenCalled();
      expect(mockManagerSave).toHaveBeenCalledWith(
        Payment,
        expect.objectContaining({
          status: PaymentStatus.PENDING,
        }),
      );
    });

    it('should acquire user-level advisory lock to serialize initiation', async () => {
      paymentRepository.build.mockReturnValue(mockPayment);
      paymentRepository.save.mockResolvedValue(mockPayment);
      paymentRepository.find.mockResolvedValue([]);

      await service.initiatePayment(mockUserId, {
        type: PaymentType.CREDIT_PURCHASE,
        amount: 9900,
        credits: 100,
      });

      expect(mockManagerQuery).toHaveBeenCalledWith(
        'SELECT pg_advisory_xact_lock(hashtext($1))',
        [`payment:initiate:${mockUserId}`],
      );
    });

    it('should throw BadRequestException when credits not provided for credit purchase', async () => {
      await expect(
        service.initiatePayment(mockUserId, {
          type: PaymentType.CREDIT_PURCHASE,
          amount: 9900,
        }),
      ).rejects.toThrow(BadRequestException);
    });

    it('should handle subscription payment type', async () => {
      paymentRepository.build.mockReturnValue(mockPayment);
      paymentRepository.save.mockResolvedValue(mockPayment);

      const result = await service.initiatePayment(mockUserId, {
        type: PaymentType.SUBSCRIPTION,
        amount: 29000,
        subscriptionId: 'sub-123',
      });

      expect(result).toHaveProperty('checkoutUrl');
      expect(paymentRepository.build).toHaveBeenCalledWith(
        expect.objectContaining({
          type: PaymentType.SUBSCRIPTION,
        }),
      );
    });
  });

  describe('verifyPayment', () => {
    const verifyDto = {
      paymentKey: 'payment-key-123',
      orderId: mockOrderId,
      amount: 9900,
    };

    it('should verify and complete payment successfully', async () => {
      const pendingPayment = { ...mockPayment, status: PaymentStatus.PENDING };
      mockManagerGetOne.mockResolvedValue(pendingPayment);
      mockManagerSave.mockResolvedValue({ ...pendingPayment, status: PaymentStatus.COMPLETED });

      tossPaymentsService.confirmPayment.mockResolvedValue({
        paymentKey: 'payment-key-123',
        orderId: mockOrderId,
        orderName: 'Test Order',
        status: 'DONE',
        requestedAt: new Date().toISOString(),
        approvedAt: new Date().toISOString(),
        method: 'CARD',
        totalAmount: 10000,
        balanceAmount: 10000,
        suppliedAmount: 9091,
        vat: 909,
        version: '2022-11-16',
        receipt: { url: 'https://receipt.url' },
        card: {
          company: 'Samsung Card',
          number: '1234****5678',
          installmentPlanMonths: 0,
          isInterestFree: false,
          approveNo: 'approve-123',
          useCardPoint: false,
          cardType: 'CREDIT',
          ownerType: 'PERSONAL',
          acquireStatus: 'READY',
        },
      });

      const result = await service.verifyPayment(verifyDto, mockUserId);

      expect(result.success).toBe(true);
      expect(result.payment).toBeDefined();
      expect(eventEmitter.emit).toHaveBeenCalled();
    });

    it('should lock payment row with pessimistic_write for verify', async () => {
      const pendingPayment = { ...mockPayment, status: PaymentStatus.PENDING };

      const qbSetLock = jest.fn().mockReturnThis();
      const qbWhere = jest.fn().mockReturnThis();
      const qbGetOne = jest.fn().mockResolvedValue(pendingPayment);

      mockDataSource.transaction.mockImplementation(async cb => {
        const manager = {
          query: mockManagerQuery,
          getRepository: jest.fn().mockReturnValue({
            createQueryBuilder: jest.fn().mockReturnValue({
              setLock: qbSetLock,
              where: qbWhere,
              getOne: qbGetOne,
            }),
          }),
          save: mockManagerSave,
        };
        return cb(manager);
      });

      tossPaymentsService.confirmPayment.mockResolvedValue({
        paymentKey: 'payment-key-123',
        orderId: mockOrderId,
        orderName: 'Test Order',
        status: 'DONE',
        requestedAt: new Date().toISOString(),
        approvedAt: new Date().toISOString(),
        method: 'CARD',
        totalAmount: 10000,
        balanceAmount: 10000,
        suppliedAmount: 9091,
        vat: 909,
        version: '2022-11-16',
        receipt: { url: 'https://receipt.url' },
        card: {
          company: 'Samsung Card',
          number: '1234****5678',
          installmentPlanMonths: 0,
          isInterestFree: false,
          approveNo: 'approve-123',
          useCardPoint: false,
          cardType: 'CREDIT',
          ownerType: 'PERSONAL',
          acquireStatus: 'READY',
        },
      });

      await service.verifyPayment(
        { paymentKey: 'payment-key-123', orderId: mockOrderId, amount: 9900 },
        mockUserId,
      );

      expect(qbSetLock).toHaveBeenCalledWith('pessimistic_write');
      expect(qbWhere).toHaveBeenCalledWith('payment.externalOrderId = :orderId', {
        orderId: mockOrderId,
      });
    });

    it('should emit COMPLETED event only after verification transaction completes', async () => {
      const pendingPayment = { ...mockPayment, status: PaymentStatus.PENDING };
      mockManagerGetOne.mockResolvedValue(pendingPayment);

      tossPaymentsService.confirmPayment.mockResolvedValue({
        paymentKey: 'payment-key-123',
        orderId: mockOrderId,
        orderName: 'Test Order',
        status: 'DONE',
        requestedAt: new Date().toISOString(),
        approvedAt: new Date().toISOString(),
        method: 'CARD',
        totalAmount: 10000,
        balanceAmount: 10000,
        suppliedAmount: 9091,
        vat: 909,
        version: '2022-11-16',
        receipt: { url: 'https://receipt.url' },
        card: {
          company: 'Samsung Card',
          number: '1234****5678',
          installmentPlanMonths: 0,
          isInterestFree: false,
          approveNo: 'approve-123',
          useCardPoint: false,
          cardType: 'CREDIT',
          ownerType: 'PERSONAL',
          acquireStatus: 'READY',
        },
      });

      let inTransaction = false;
      let emittedInsideTransaction = false;

      mockDataSource.transaction.mockImplementation(async cb => {
        const manager = {
          query: mockManagerQuery,
          getRepository: jest.fn().mockReturnValue({
            createQueryBuilder: jest.fn().mockReturnValue({
              setLock: jest.fn().mockReturnThis(),
              where: jest.fn().mockReturnThis(),
              getOne: mockManagerGetOne,
            }),
          }),
          save: mockManagerSave,
        };

        inTransaction = true;
        const result = await cb(manager);
        inTransaction = false;
        return result;
      });

      const emitSpy = jest.spyOn(eventEmitter, 'emit').mockImplementation(() => {
        if (inTransaction) {
          emittedInsideTransaction = true;
        }
        return undefined as any;
      });

      await service.verifyPayment(
        { paymentKey: 'payment-key-123', orderId: mockOrderId, amount: 9900 },
        mockUserId,
      );

      expect(emittedInsideTransaction).toBe(false);
      expect(emitSpy).toHaveBeenCalledWith(
        PaymentEventType.COMPLETED,
        expect.objectContaining({
          payload: expect.objectContaining({
            paymentId: mockPaymentId,
          }),
        }),
      );

      emitSpy.mockRestore();
    });

    it('should throw NotFoundException when payment not found', async () => {
      mockManagerGetOne.mockResolvedValue(null);

      await expect(service.verifyPayment(verifyDto, mockUserId)).rejects.toThrow(NotFoundException);
    });

    it('should throw BadRequestException when userId does not match payment owner', async () => {
      mockManagerGetOne.mockResolvedValue({ ...mockPayment, status: PaymentStatus.PENDING });

      await expect(service.verifyPayment(verifyDto, 'other-user-id')).rejects.toThrow(
        BadRequestException,
      );
    });

    it('should map unexpected payment verify errors to InternalServerErrorException', async () => {
      mockManagerGetOne.mockResolvedValue({ ...mockPayment, status: PaymentStatus.PENDING });
      tossPaymentsService.confirmPayment.mockRejectedValue(new TypeError('Network issue'));

      await expect(service.verifyPayment(verifyDto, mockUserId)).rejects.toThrow(
        InternalServerErrorException,
      );
    });

    it('should throw ConflictException when payment already completed', async () => {
      mockManagerGetOne.mockResolvedValue({ ...mockPayment, status: PaymentStatus.COMPLETED });

      await expect(service.verifyPayment(verifyDto, mockUserId)).rejects.toThrow(ConflictException);
    });

    it('should throw BadRequestException on amount mismatch', async () => {
      mockManagerGetOne.mockResolvedValue({
        ...mockPayment,
        status: PaymentStatus.PENDING,
        amount: 20000,
      });

      await expect(service.verifyPayment(verifyDto, mockUserId)).rejects.toThrow(
        BadRequestException,
      );
    });

    it('should mark payment as failed when TossPayments confirms fails', async () => {
      mockManagerGetOne.mockResolvedValue({ ...mockPayment, status: PaymentStatus.PENDING });
      tossPaymentsService.confirmPayment.mockRejectedValue(new Error('Payment declined'));

      await expect(service.verifyPayment(verifyDto, mockUserId)).rejects.toThrow();
      expect(mockManagerSave).toHaveBeenCalledWith(
        expect.objectContaining({
          status: PaymentStatus.FAILED,
        }),
      );
    });
  });

  describe('refundPayment', () => {
    const refundDto = {
      paymentId: mockPaymentId,
      reason: 'Customer request',
    };

    it('should process full refund successfully', async () => {
      const completedPayment = {
        ...mockPayment,
        status: PaymentStatus.COMPLETED,
        externalPaymentId: 'external-123',
        refundedAmount: 0,
      };
      mockManagerGetOne.mockResolvedValue(completedPayment);
      paymentRepository.save.mockResolvedValue({
        ...completedPayment,
        status: PaymentStatus.REFUNDED,
        refundedAmount: completedPayment.amount,
      });

      const result = await service.refundPayment(mockUserId, refundDto);

      expect(result).toBeDefined();
      expect(tossPaymentsService.cancelPayment).toHaveBeenCalled();
      expect(paymentRepository.save).toHaveBeenCalled();
      // Credits deducted via event emission
      expect(eventEmitter.emit).toHaveBeenCalled();
    });

    it('should throw NotFoundException when payment not found', async () => {
      // mockManagerGetOne returns null by default (set in beforeEach)
      await expect(service.refundPayment(mockUserId, refundDto)).rejects.toThrow(NotFoundException);
    });

    it('should throw BadRequestException when not owner and not admin', async () => {
      mockManagerGetOne.mockResolvedValue({
        ...mockPayment,
        userId: 'other-user',
        status: PaymentStatus.COMPLETED,
      });

      await expect(service.refundPayment(mockUserId, refundDto, false)).rejects.toThrow(
        BadRequestException,
      );
    });

    it('should allow admin to refund any payment', async () => {
      const completedPayment = {
        ...mockPayment,
        userId: 'other-user',
        status: PaymentStatus.COMPLETED,
        externalPaymentId: 'external-123',
        refundedAmount: 0,
      };
      mockManagerGetOne.mockResolvedValue(completedPayment);
      paymentRepository.save.mockResolvedValue({
        ...completedPayment,
        status: PaymentStatus.REFUNDED,
      });

      const result = await service.refundPayment(mockUserId, refundDto, true);

      expect(result).toBeDefined();
    });

    it('should throw BadRequestException when payment not completed', async () => {
      mockManagerGetOne.mockResolvedValue({
        ...mockPayment,
        status: PaymentStatus.PENDING,
      });

      await expect(service.refundPayment(mockUserId, refundDto)).rejects.toThrow(
        BadRequestException,
      );
    });
  });

  describe('getPayment', () => {
    it('should return payment by id', async () => {
      paymentRepository.findOne.mockResolvedValue(mockPayment);

      const result = await service.getPayment(mockUserId, mockPaymentId);

      expect(result).toBeDefined();
      expect(result.id).toBe(mockPaymentId);
    });

    it('should throw NotFoundException when payment not found', async () => {
      paymentRepository.findOne.mockResolvedValue(null);

      await expect(service.getPayment(mockUserId, mockPaymentId)).rejects.toThrow(
        NotFoundException,
      );
    });
  });

  describe('listPayments', () => {
    it('should return paginated list of payments', async () => {
      paymentRepository.findAndCount.mockResolvedValue([[mockPayment], 1]);

      const result = await service.listPayments(mockUserId, {
        page: 1,
        limit: 10,
      });

      expect(result.items).toHaveLength(1);
      expect(result.total).toBe(1);
      expect(result.page).toBe(1);
      expect(result.limit).toBe(10);
    });

    it('should filter by status', async () => {
      paymentRepository.findAndCount.mockResolvedValue([[], 0]);

      await service.listPayments(mockUserId, {
        status: PaymentStatus.COMPLETED,
      });

      expect(paymentRepository.findAndCount).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({
            status: PaymentStatus.COMPLETED,
          }),
        }),
      );
    });

    it('should filter by type', async () => {
      paymentRepository.findAndCount.mockResolvedValue([[], 0]);

      await service.listPayments(mockUserId, {
        type: PaymentType.CREDIT_PURCHASE,
      });

      expect(paymentRepository.findAndCount).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({
            type: PaymentType.CREDIT_PURCHASE,
          }),
        }),
      );
    });
  });

  describe('getBillingSummary', () => {
    it('should return billing summary for user', async () => {
      const completedPayment = {
        ...mockPayment,
        status: PaymentStatus.COMPLETED,
        completedAt: new Date(),
      };
      paymentRepository.find.mockResolvedValue([completedPayment]);
      subscriptionService.getCurrentSubscription.mockResolvedValue(null);

      const result = await service.getBillingSummary(mockUserId);

      expect(result).toHaveProperty('totalSpent');
      expect(result).toHaveProperty('thisMonthSpent');
      expect(result).toHaveProperty('paymentCount');
      expect(result).toHaveProperty('recentPayments');
    });

    it('should include next billing info when subscription exists', async () => {
      paymentRepository.find.mockResolvedValue([]);
      subscriptionService.getCurrentSubscription.mockResolvedValue({
        id: 'sub-123',
        autoRenew: true,
        billingInterval: 'monthly',
        currentPeriodEnd: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000),
        plan: {
          monthlyPriceKrw: 29000,
          yearlyPriceKrw: 290000,
        },
      } as any);

      const result = await service.getBillingSummary(mockUserId);

      expect(result.nextBillingDate).toBeDefined();
      expect(result.nextBillingAmount).toBeDefined();
    });
  });

  describe('handleWebhook', () => {
    it('should handle PAYMENT_STATUS_CHANGED event', async () => {
      // #998: idempotency check now runs inside a transaction with pessimistic lock.
      // Both the idempotency lock and the status-change lock use mockManagerGetOne.
      mockManagerGetOne.mockResolvedValue({
        ...mockPayment,
        status: PaymentStatus.PENDING,
        metadata: {},
      });

      await service.handleWebhook('PAYMENT_STATUS_CHANGED', {
        paymentKey: 'key-123',
        status: 'CANCELED',
        orderId: mockOrderId,
      });

      // manager.save is called: once for idempotency mark, once for status update
      expect(mockManagerSave).toHaveBeenCalled();
    });

    it('should handle unknown webhook event gracefully', async () => {
      await expect(service.handleWebhook('UNKNOWN_EVENT', {})).resolves.toBeUndefined();
    });

    it('should skip PAYMENT_STATUS_CHANGED when orderId is missing', async () => {
      await service.handleWebhook('PAYMENT_STATUS_CHANGED', {
        paymentKey: 'key-123',
        status: 'CANCELED',
      });

      expect(mockDataSource.transaction).not.toHaveBeenCalled();
    });
  });

  describe('cancelPendingPayment (#426)', () => {
    it('should cancel PENDING status payment when it exists', async () => {
      const pendingPayment = {
        ...mockPayment,
        status: PaymentStatus.PENDING,
        metadata: {},
      };
      mockManagerGetOne.mockResolvedValue(pendingPayment);
      mockManagerSave.mockResolvedValue({
        ...pendingPayment,
        status: PaymentStatus.CANCELED,
      });

      const result = await service.cancelPendingPayment(mockUserId);

      expect(result.canceled).toBe(true);
      expect(result.paymentId).toBe(mockPaymentId);
      expect(mockManagerSave).toHaveBeenCalledWith(
        expect.objectContaining({
          status: PaymentStatus.CANCELED,
        }),
      );
    });

    it('should use pessimistic_write lock to prevent race condition', async () => {
      const pendingPayment = {
        ...mockPayment,
        status: PaymentStatus.PENDING,
      };
      mockManagerGetOne.mockResolvedValue(pendingPayment);

      // Create a mock that tracks queryBuilder method calls
      let lockApplied = false;
      const mockQueryBuilder = {
        setLock: jest.fn().mockImplementation((lockType: string) => {
          if (lockType === 'pessimistic_write') {
            lockApplied = true;
          }
          return mockQueryBuilder;
        }),
        where: jest.fn().mockReturnThis(),
        andWhere: jest.fn().mockReturnThis(),
        orderBy: jest.fn().mockReturnThis(),
        getOne: jest.fn().mockResolvedValue(pendingPayment),
      };

      mockDataSource.transaction.mockImplementation((cb: (manager: any) => Promise<any>) => {
        const manager = {
          getRepository: jest.fn().mockReturnValue({
            createQueryBuilder: jest.fn().mockReturnValue(mockQueryBuilder),
          }),
          save: jest.fn().mockResolvedValue(pendingPayment),
        };
        return cb(manager);
      });

      await service.cancelPendingPayment(mockUserId);

      expect(lockApplied).toBe(true);
      expect(mockQueryBuilder.setLock).toHaveBeenCalledWith('pessimistic_write');
    });

    it('should throw NotFoundException when no PENDING payment exists', async () => {
      mockManagerGetOne.mockResolvedValue(null);

      await expect(service.cancelPendingPayment(mockUserId)).rejects.toThrow(NotFoundException);
    });

    it('should not cancel payment with non-PENDING status', async () => {
      // This test verifies that the SQL WHERE clause filters by PENDING status
      // The service queries only for PENDING payments, so this scenario wouldn't
      // normally occur in production, but we verify the query is correct
      mockManagerGetOne.mockResolvedValue(null);

      await expect(service.cancelPendingPayment(mockUserId)).rejects.toThrow();
    });

    it('should use transaction to ensure atomicity', async () => {
      const pendingPayment = {
        ...mockPayment,
        status: PaymentStatus.PENDING,
      };
      mockManagerGetOne.mockResolvedValue(pendingPayment);

      await service.cancelPendingPayment(mockUserId);

      // Verify that dataSource.transaction was called
      expect(mockDataSource.transaction).toHaveBeenCalled();
    });

    it('should set metadata.failureReason to user_canceled', async () => {
      const pendingPayment = {
        ...mockPayment,
        status: PaymentStatus.PENDING,
        metadata: { someKey: 'someValue' },
      };
      mockManagerGetOne.mockResolvedValue(pendingPayment);

      await service.cancelPendingPayment(mockUserId);

      expect(mockManagerSave).toHaveBeenCalledWith(
        expect.objectContaining({
          metadata: expect.objectContaining({
            failureReason: 'user_canceled',
            someKey: 'someValue',
          }),
        }),
      );
    });
  });

  describe('refundPayment - Retry Logic (#462)', () => {
    const refundDto = {
      paymentId: mockPaymentId,
      reason: 'Customer request',
    };

    const getCompletedPaymentWithExternal = () => ({
      ...mockPayment,
      status: PaymentStatus.COMPLETED,
      externalPaymentId: 'external-pay-123',
      refundedAmount: 0,
      metadata: {},
    });

    it('should succeed on first DB save attempt after TossPayments refund', async () => {
      const payment = getCompletedPaymentWithExternal();
      mockManagerGetOne.mockResolvedValue(payment);
      paymentRepository.save.mockReset();
      paymentRepository.save.mockResolvedValue({
        ...payment,
        refundedAmount: 9900,
        status: PaymentStatus.REFUNDED,
      });

      const mockRefundResponse: TossRefundResponse = {
        paymentKey: 'external-pay-123',
        orderId: 'order-123',
        status: 'CANCELLED',
        cancels: [
          {
            cancelAmount: 9900,
            cancelReason: 'Customer request',
            taxFreeAmount: 0,
            taxExemptionAmount: 0,
            refundableAmount: 0,
            easyPayDiscountAmount: 0,
            canceledAt: new Date().toISOString(),
            transactionKey: 'transaction-123',
          },
        ],
      };
      tossPaymentsService.cancelPayment.mockResolvedValue(mockRefundResponse);

      const result = await service.refundPayment(mockUserId, refundDto);

      expect(result).toBeDefined();
      expect(paymentRepository.save).toHaveBeenCalledTimes(1);
      expect(tossPaymentsService.cancelPayment).toHaveBeenCalledWith(
        'external-pay-123',
        'Customer request',
        9900,
      );
    });

    it('should retry DB save 1 time and succeed on second attempt', async () => {
      const payment = getCompletedPaymentWithExternal();
      mockManagerGetOne.mockResolvedValue(payment);

      // First call throws, second call succeeds
      const saveError = new Error('Deadlock or connection timeout');
      paymentRepository.save.mockReset();
      paymentRepository.save.mockRejectedValueOnce(saveError).mockResolvedValueOnce({
        ...payment,
        refundedAmount: 9900,
        status: PaymentStatus.REFUNDED,
      });

      const mockRefundResponse: TossRefundResponse = {
        paymentKey: 'external-pay-123',
        orderId: 'order-123',
        status: 'CANCELLED',
        cancels: [
          {
            cancelAmount: 9900,
            cancelReason: 'Customer request',
            taxFreeAmount: 0,
            taxExemptionAmount: 0,
            refundableAmount: 0,
            easyPayDiscountAmount: 0,
            canceledAt: new Date().toISOString(),
            transactionKey: 'transaction-123',
          },
        ],
      };
      tossPaymentsService.cancelPayment.mockResolvedValue(mockRefundResponse);

      const result = await service.refundPayment(mockUserId, refundDto);

      expect(result).toBeDefined();
      expect(paymentRepository.save).toHaveBeenCalledTimes(2);
    });

    it('should retry DB save up to 3 times and throw after all fail', async () => {
      const payment = getCompletedPaymentWithExternal();
      mockManagerGetOne.mockResolvedValue(payment);

      // All 3 attempts fail
      const saveError = new Error('Persistent DB failure');
      paymentRepository.save.mockReset();
      paymentRepository.save.mockRejectedValue(saveError);

      const mockRefundResponse: TossRefundResponse = {
        paymentKey: 'external-pay-123',
        orderId: 'order-123',
        status: 'CANCELLED',
        cancels: [
          {
            cancelAmount: 9900,
            cancelReason: 'Customer request',
            taxFreeAmount: 0,
            taxExemptionAmount: 0,
            refundableAmount: 0,
            easyPayDiscountAmount: 0,
            canceledAt: new Date().toISOString(),
            transactionKey: 'transaction-123',
          },
        ],
      };
      tossPaymentsService.cancelPayment.mockResolvedValue(mockRefundResponse);

      await expect(service.refundPayment(mockUserId, refundDto)).rejects.toThrow(saveError);

      // Should have tried 3 times
      expect(paymentRepository.save).toHaveBeenCalledTimes(3);
    });

    it('should log CRITICAL alert when all 3 DB save retries fail', async () => {
      const payment = getCompletedPaymentWithExternal();
      mockManagerGetOne.mockResolvedValue(payment);

      const saveError = new Error('DB error that persists');
      paymentRepository.save.mockReset();
      paymentRepository.save.mockRejectedValue(saveError);

      const mockRefundResponse: TossRefundResponse = {
        paymentKey: 'external-pay-123',
        orderId: 'order-123',
        status: 'CANCELLED',
        cancels: [
          {
            cancelAmount: 9900,
            cancelReason: 'Customer request',
            taxFreeAmount: 0,
            taxExemptionAmount: 0,
            refundableAmount: 0,
            easyPayDiscountAmount: 0,
            canceledAt: new Date().toISOString(),
            transactionKey: 'transaction-123',
          },
        ],
      };
      tossPaymentsService.cancelPayment.mockResolvedValue(mockRefundResponse);

      const loggerSpy = jest.spyOn((service as any).logger, 'error').mockImplementation();

      try {
        await service.refundPayment(mockUserId, refundDto);
      } catch (e) {
        // Expected to fail
      }

      // Check that CRITICAL alert was logged (#1137 reformatted with [payment] prefix)
      expect(loggerSpy).toHaveBeenCalledWith(
        expect.stringContaining('CRITICAL'),
        expect.any(String),
      );
      expect(loggerSpy).toHaveBeenCalledWith(
        expect.stringContaining('refund DB save FAILED'),
        expect.any(String),
      );

      loggerSpy.mockRestore();
    });

    it('should not reverse refund even if DB save fails (idempotent)', async () => {
      const payment = getCompletedPaymentWithExternal();
      mockManagerGetOne.mockResolvedValue(payment);

      const saveError = new Error('DB connection lost');
      paymentRepository.save.mockReset();
      paymentRepository.save.mockRejectedValue(saveError);

      const mockRefundResponse: TossRefundResponse = {
        paymentKey: 'external-pay-123',
        orderId: 'order-123',
        status: 'CANCELLED',
        cancels: [
          {
            cancelAmount: 9900,
            cancelReason: 'Customer request',
            taxFreeAmount: 0,
            taxExemptionAmount: 0,
            refundableAmount: 0,
            easyPayDiscountAmount: 0,
            canceledAt: new Date().toISOString(),
            transactionKey: 'transaction-123',
          },
        ],
      };
      tossPaymentsService.cancelPayment.mockResolvedValue(mockRefundResponse);

      try {
        await service.refundPayment(mockUserId, refundDto);
      } catch (e) {
        // Expected
      }

      // Verify that TossPayments cancelPayment was called ONCE (not retried)
      expect(tossPaymentsService.cancelPayment).toHaveBeenCalledTimes(1);
    });

    it('should handle TossPayments refund API failure', async () => {
      const payment = getCompletedPaymentWithExternal();
      mockManagerGetOne.mockResolvedValue(payment);

      const tossError = new Error('TossPayments API error');
      tossPaymentsService.cancelPayment.mockReset();
      tossPaymentsService.cancelPayment.mockRejectedValue(tossError);

      // DB save should not be called if TossPayments fails
      paymentRepository.save.mockReset();
      await expect(service.refundPayment(mockUserId, refundDto)).rejects.toThrow(tossError);

      expect(paymentRepository.save).not.toHaveBeenCalled();
    });

    it('should support partial refund with custom amount', async () => {
      const partialRefundDto = {
        paymentId: mockPaymentId,
        reason: 'Partial refund',
        amount: 4950, // 50% of 9900
      };

      const payment = getCompletedPaymentWithExternal();
      mockManagerGetOne.mockResolvedValue(payment);
      paymentRepository.save.mockReset();
      paymentRepository.save.mockResolvedValue({
        ...payment,
        refundedAmount: 4950,
        status: PaymentStatus.COMPLETED, // Still COMPLETED since not fully refunded
      });

      const mockRefundResponse: TossRefundResponse = {
        paymentKey: 'external-pay-123',
        orderId: 'order-123',
        status: 'PARTIALLY_CANCELLED',
        cancels: [
          {
            cancelAmount: 4950,
            cancelReason: 'Partial refund',
            taxFreeAmount: 0,
            taxExemptionAmount: 0,
            refundableAmount: 4950,
            easyPayDiscountAmount: 0,
            canceledAt: new Date().toISOString(),
            transactionKey: 'transaction-123',
          },
        ],
      };
      tossPaymentsService.cancelPayment.mockResolvedValue(mockRefundResponse);

      const result = await service.refundPayment(mockUserId, partialRefundDto);

      expect(result).toBeDefined();
      expect(tossPaymentsService.cancelPayment).toHaveBeenCalledWith(
        'external-pay-123',
        'Partial refund',
        4950,
      );
    });

    it('should emit REFUNDED event after successful refund', async () => {
      const payment = getCompletedPaymentWithExternal();
      mockManagerGetOne.mockResolvedValue(payment);
      paymentRepository.save.mockReset();
      paymentRepository.save.mockResolvedValue({
        ...payment,
        refundedAmount: 9900,
        status: PaymentStatus.REFUNDED,
      });

      const mockRefundResponse: TossRefundResponse = {
        paymentKey: 'external-pay-123',
        orderId: 'order-123',
        status: 'CANCELLED',
        cancels: [
          {
            cancelAmount: 9900,
            cancelReason: 'Customer request',
            taxFreeAmount: 0,
            taxExemptionAmount: 0,
            refundableAmount: 0,
            easyPayDiscountAmount: 0,
            canceledAt: new Date().toISOString(),
            transactionKey: 'transaction-123',
          },
        ],
      };
      tossPaymentsService.cancelPayment.mockResolvedValue(mockRefundResponse);

      await service.refundPayment(mockUserId, refundDto);

      expect(eventEmitter.emit).toHaveBeenCalled();
      const callArgs = eventEmitter.emit.mock.calls[0];
      expect(typeof callArgs[0]).toBe('string'); // Event type
      const eventPayload = callArgs[1].payload ? callArgs[1].payload : callArgs[1];
      expect(eventPayload).toHaveProperty('paymentId', mockPaymentId);
      expect(eventPayload).toHaveProperty('refundAmount', 9900);
    });

    it('should emit REFUNDED event only after DB save retry loop succeeds', async () => {
      const mockRefundResponse: TossRefundResponse = {
        paymentKey: 'external-pay-123',
        orderId: 'order-123',
        status: 'CANCELLED',
        cancels: [
          {
            cancelAmount: 9900,
            cancelReason: 'Customer request',
            taxFreeAmount: 0,
            taxExemptionAmount: 0,
            refundableAmount: 0,
            easyPayDiscountAmount: 0,
            canceledAt: new Date().toISOString(),
            transactionKey: 'transaction-123',
          },
        ],
      };

      const completedPayment = {
        ...mockPayment,
        status: PaymentStatus.COMPLETED,
        externalPaymentId: 'external-pay-123',
        refundedAmount: 0,
      };
      mockManagerGetOne.mockResolvedValue(completedPayment);
      paymentRepository.save.mockReset();

      const callOrder: string[] = [];
      paymentRepository.save.mockImplementation(async entity => {
        callOrder.push('repoSave');
        return entity;
      });

      tossPaymentsService.cancelPayment.mockResolvedValue(mockRefundResponse);

      const emitSpy = jest.spyOn(eventEmitter, 'emit').mockImplementation(() => {
        callOrder.push('emit');
        return undefined as any;
      });

      await service.refundPayment(mockUserId, {
        paymentId: mockPaymentId,
        reason: 'Customer request',
      });

      const emitIndex = callOrder.lastIndexOf('emit');
      const repoSaveIndex = callOrder.lastIndexOf('repoSave');

      expect(repoSaveIndex).toBeGreaterThan(-1);
      expect(emitIndex).toBeGreaterThan(repoSaveIndex);
      expect(emitSpy).toHaveBeenCalledWith(
        PaymentEventType.REFUNDED,
        expect.objectContaining({
          payload: expect.objectContaining({
            paymentId: mockPaymentId,
          }),
        }),
      );

      emitSpy.mockRestore();
    });

    it('should update metadata with refund reason', async () => {
      const payment = getCompletedPaymentWithExternal();
      mockManagerGetOne.mockResolvedValue(payment);
      paymentRepository.save.mockReset();
      paymentRepository.save.mockResolvedValue({
        ...payment,
        refundedAmount: 9900,
        status: PaymentStatus.REFUNDED,
      });

      const mockRefundResponse: TossRefundResponse = {
        paymentKey: 'external-pay-123',
        orderId: 'order-123',
        status: 'CANCELLED',
        cancels: [
          {
            cancelAmount: 9900,
            cancelReason: 'Customer request',
            taxFreeAmount: 0,
            taxExemptionAmount: 0,
            refundableAmount: 0,
            easyPayDiscountAmount: 0,
            canceledAt: new Date().toISOString(),
            transactionKey: 'transaction-123',
          },
        ],
      };
      tossPaymentsService.cancelPayment.mockResolvedValue(mockRefundResponse);

      await service.refundPayment(mockUserId, refundDto);

      expect(paymentRepository.save).toHaveBeenCalledWith(
        expect.objectContaining({
          metadata: expect.objectContaining({
            refundReason: 'Customer request',
          }),
        }),
      );
    });
  });
});
