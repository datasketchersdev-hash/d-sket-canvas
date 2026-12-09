import { Test, TestingModule } from '@nestjs/testing';
import { INestApplication, ValidationPipe } from '@nestjs/common';
import * as request from 'supertest';
import { getRepositoryToken } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { AppModule } from '../src/app.module';
import { Payment, PaymentStatus, PaymentType, PaymentMethod } from '../src/entities/payment.entity';
import { User } from '../src/entities/user.entity';
import { PaymentService } from '../src/modules/payment/payment.service';
import { TossPaymentsService } from '../src/modules/payment/tosspayments.service';

/**
 * Payment E2E Tests
 *
 * Integration tests for payment operations including:
 * - Credit package listing
 * - Payment initiation
 * - Payment verification
 * - Payment refund
 * - Payment history with pagination
 * - Billing summary
 */
describe('Payment Controller E2E Tests', () => {
  let app: INestApplication;
  let paymentRepository: Repository<Payment>;
  let userRepository: Repository<User>;
  let paymentService: PaymentService;
  let tossPaymentsService: TossPaymentsService;

  let testUser: User;
  let testUserToken: string;
  let testPayment: Payment;

  const API_PREFIX = '/api/v1';

  beforeAll(async () => {
    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();
    app = moduleFixture.createNestApplication();
    app.setGlobalPrefix('api/v1');
    app.useGlobalPipes(
      new ValidationPipe({
        whitelist: true,
        transform: true,
        forbidNonWhitelisted: true,
      }),
    );

    await app.init();

    paymentRepository = moduleFixture.get<Repository<Payment>>(getRepositoryToken(Payment));
    userRepository = moduleFixture.get<Repository<User>>(getRepositoryToken(User));
    paymentService = moduleFixture.get<PaymentService>(PaymentService);
    tossPaymentsService = moduleFixture.get<TossPaymentsService>(TossPaymentsService);

    // Create test user
    testUser = userRepository.create({
      email: 'payment-test@example.com',
      name: 'Payment Test User',
      provider: 'email',
      providerId: 'payment-test',
    });
    await userRepository.save(testUser);

    // Generate test token (mock)
    testUserToken = 'test-token-payment';
  });

  afterAll(async () => {
    // Cleanup
    await paymentRepository.delete({ userId: testUser.id });
    await userRepository.delete({ id: testUser.id });
    await app.close();
  });

  beforeEach(async () => {
    // Clean up payments before each test
    await paymentRepository.delete({ userId: testUser.id });

    // Create test payment
    testPayment = paymentRepository.create({
      userId: testUser.id,
      type: PaymentType.CREDIT_PURCHASE,
      status: PaymentStatus.COMPLETED,
      amount: 39900,
      currency: 'KRW',
      description: 'Credit purchase: 500 credits (+50 bonus)',
      externalOrderId: 'order-test-123',
      externalPaymentId: 'payment-test-123',
      gateway: 'tosspayments',
      method: PaymentMethod.CARD,
      refundedAmount: 0,
      metadata: {
        creditsPurchased: 550,
        paymentKey: 'test-payment-key',
        receiptUrl: 'https://receipt.example.com/test',
      },
      completedAt: new Date(),
    });
    await paymentRepository.save(testPayment);
  });

  describe('GET /payments/credit-packages', () => {
    it('should return list of available credit packages', async () => {
      const response = await request(app.getHttpServer())
        .get(`${API_PREFIX}/payments/credit-packages`)
        .set('Authorization', `Bearer ${testUserToken}`)
        .expect(200);

      expect(Array.isArray(response.body)).toBe(true);
      expect(response.body.length).toBeGreaterThan(0);

      const firstPackage = response.body[0];
      expect(firstPackage).toHaveProperty('id');
      expect(firstPackage).toHaveProperty('credits');
      expect(firstPackage).toHaveProperty('priceKrw');
      expect(firstPackage).toHaveProperty('bonusCredits');
      expect(firstPackage).toHaveProperty('isPopular');
    });

    it('should include popular package', async () => {
      const response = await request(app.getHttpServer())
        .get(`${API_PREFIX}/payments/credit-packages`)
        .set('Authorization', `Bearer ${testUserToken}`)
        .expect(200);

      const popularPackage = response.body.find((pkg: any) => pkg.isPopular === true);
      expect(popularPackage).toBeDefined();
    });
  });

  describe('GET /payments/client-key', () => {
    it('should return TossPayments client key', async () => {
      const response = await request(app.getHttpServer())
        .get(`${API_PREFIX}/payments/client-key`)
        .set('Authorization', `Bearer ${testUserToken}`)
        .expect(200);

      expect(response.body).toHaveProperty('clientKey');
      expect(typeof response.body.clientKey).toBe('string');
    });

    it('should return same client key for multiple requests', async () => {
      const response1 = await request(app.getHttpServer())
        .get(`${API_PREFIX}/payments/client-key`)
        .set('Authorization', `Bearer ${testUserToken}`)
        .expect(200);

      const response2 = await request(app.getHttpServer())
        .get(`${API_PREFIX}/payments/client-key`)
        .set('Authorization', `Bearer ${testUserToken}`)
        .expect(200);

      expect(response1.body.clientKey).toBe(response2.body.clientKey);
    });
  });

  describe('POST /payments/initiate', () => {
    it('should initiate credit purchase payment', async () => {
      const initiateDto = {
        type: PaymentType.CREDIT_PURCHASE,
        amount: 39900,
        credits: 500,
      };

      const response = await request(app.getHttpServer())
        .post(`${API_PREFIX}/payments/initiate`)
        .set('Authorization', `Bearer ${testUserToken}`)
        .send(initiateDto)
        .expect(201);

      expect(response.body).toHaveProperty('paymentId');
      expect(response.body).toHaveProperty('orderId');
      expect(response.body).toHaveProperty('checkoutUrl');
      expect(response.body).toHaveProperty('amount');
      expect(response.body).toHaveProperty('orderName');
      expect(response.body.amount).toBe(39900);
    });

    it('should fail without authentication', async () => {
      const initiateDto = {
        type: PaymentType.CREDIT_PURCHASE,
        amount: 39900,
        credits: 500,
      };

      await request(app.getHttpServer())
        .post(`${API_PREFIX}/payments/initiate`)
        .send(initiateDto)
        .expect(401);
    });

    it('should fail with amount below minimum', async () => {
      const initiateDto = {
        type: PaymentType.CREDIT_PURCHASE,
        amount: 500, // Below 1000 KRW minimum
        credits: 100,
      };

      await request(app.getHttpServer())
        .post(`${API_PREFIX}/payments/initiate`)
        .set('Authorization', `Bearer ${testUserToken}`)
        .send(initiateDto)
        .expect(400);
    });

    it('should fail for credit purchase without credits field', async () => {
      const initiateDto = {
        type: PaymentType.CREDIT_PURCHASE,
        amount: 39900,
      };

      await request(app.getHttpServer())
        .post(`${API_PREFIX}/payments/initiate`)
        .set('Authorization', `Bearer ${testUserToken}`)
        .send(initiateDto)
        .expect(400);
    });

    it('should accept custom success/fail URLs', async () => {
      const initiateDto = {
        type: PaymentType.CREDIT_PURCHASE,
        amount: 39900,
        credits: 500,
        successUrl: 'https://example.com/success',
        failUrl: 'https://example.com/fail',
      };

      const response = await request(app.getHttpServer())
        .post(`${API_PREFIX}/payments/initiate`)
        .set('Authorization', `Bearer ${testUserToken}`)
        .send(initiateDto)
        .expect(201);

      expect(response.body).toHaveProperty('checkoutUrl');
    });

    it('should create pending payment record', async () => {
      const initiateDto = {
        type: PaymentType.CREDIT_PURCHASE,
        amount: 39900,
        credits: 500,
      };

      const response = await request(app.getHttpServer())
        .post(`${API_PREFIX}/payments/initiate`)
        .set('Authorization', `Bearer ${testUserToken}`)
        .send(initiateDto)
        .expect(201);

      const payment = await paymentRepository.findOne({
        where: { id: response.body.paymentId },
      });

      expect(payment).toBeDefined();
      expect(payment?.status).toBe(PaymentStatus.PENDING);
      expect(payment?.amount).toBe(39900);
    });
  });

  describe('POST /payments/verify', () => {
    let pendingPayment: Payment;

    beforeEach(async () => {
      // Create pending payment for verification
      pendingPayment = paymentRepository.create({
        userId: testUser.id,
        type: PaymentType.CREDIT_PURCHASE,
        status: PaymentStatus.PENDING,
        amount: 39900,
        currency: 'KRW',
        description: 'Credit purchase: 500 credits',
        externalOrderId: 'order-verify-test',
        gateway: 'tosspayments',
        refundedAmount: 0,
        metadata: {
          creditsPurchased: 550,
        },
      });
      await paymentRepository.save(pendingPayment);

      // Mock TossPayments service
      jest.spyOn(tossPaymentsService, 'confirmPayment').mockResolvedValue({
        paymentKey: 'test-payment-key',
        orderId: 'order-verify-test',
        method: 'CARD',
        totalAmount: 39900,
        status: 'DONE',
        approvedAt: new Date().toISOString(),
        receipt: { url: 'https://receipt.example.com/test' },
        card: {
          company: 'Test Card',
          number: '1234-****-****-5678',
          installmentPlanMonths: 0,
          isInterestFree: true,
        },
      } as any);
    });

    afterEach(() => {
      jest.restoreAllMocks();
    });

    it('should verify and complete payment', async () => {
      const verifyDto = {
        paymentKey: 'test-payment-key',
        orderId: 'order-verify-test',
        amount: 39900,
      };

      const response = await request(app.getHttpServer())
        .post(`${API_PREFIX}/payments/verify`)
        .set('Authorization', `Bearer ${testUserToken}`)
        .send(verifyDto)
        .expect(200);

      expect(response.body).toHaveProperty('payment');
      expect(response.body).toHaveProperty('success', true);
      expect(response.body).toHaveProperty('creditsAdded');
      expect(response.body.payment.status).toBe(PaymentStatus.COMPLETED);
    });

    it('should fail for non-existent order', async () => {
      const verifyDto = {
        paymentKey: 'test-payment-key',
        orderId: 'non-existent-order',
        amount: 39900,
      };

      await request(app.getHttpServer())
        .post(`${API_PREFIX}/payments/verify`)
        .set('Authorization', `Bearer ${testUserToken}`)
        .send(verifyDto)
        .expect(404);
    });

    it('should fail for amount mismatch', async () => {
      const verifyDto = {
        paymentKey: 'test-payment-key',
        orderId: 'order-verify-test',
        amount: 50000, // Different amount
      };

      await request(app.getHttpServer())
        .post(`${API_PREFIX}/payments/verify`)
        .set('Authorization', `Bearer ${testUserToken}`)
        .send(verifyDto)
        .expect(400);
    });

    it('should fail for already completed payment', async () => {
      // Mark payment as completed
      pendingPayment.status = PaymentStatus.COMPLETED;
      await paymentRepository.save(pendingPayment);

      const verifyDto = {
        paymentKey: 'test-payment-key',
        orderId: 'order-verify-test',
        amount: 39900,
      };

      await request(app.getHttpServer())
        .post(`${API_PREFIX}/payments/verify`)
        .set('Authorization', `Bearer ${testUserToken}`)
        .send(verifyDto)
        .expect(409);
    });

    it('should update payment with card details', async () => {
      const verifyDto = {
        paymentKey: 'test-payment-key',
        orderId: 'order-verify-test',
        amount: 39900,
      };

      await request(app.getHttpServer())
        .post(`${API_PREFIX}/payments/verify`)
        .set('Authorization', `Bearer ${testUserToken}`)
        .send(verifyDto)
        .expect(200);

      const updatedPayment = await paymentRepository.findOne({
        where: { externalOrderId: 'order-verify-test' },
      });

      expect(updatedPayment?.status).toBe(PaymentStatus.COMPLETED);
      expect(updatedPayment?.externalPaymentId).toBe('test-payment-key');
      expect(updatedPayment?.method).toBe(PaymentMethod.CARD);
      expect(updatedPayment?.metadata?.card).toBeDefined();
    });
  });

  describe('GET /payments/:id', () => {
    it('should get payment details by ID', async () => {
      const response = await request(app.getHttpServer())
        .get(`${API_PREFIX}/payments/${testPayment.id}`)
        .set('Authorization', `Bearer ${testUserToken}`)
        .expect(200);

      expect(response.body).toHaveProperty('id', testPayment.id);
      expect(response.body).toHaveProperty('userId', testUser.id);
      expect(response.body).toHaveProperty('type', PaymentType.CREDIT_PURCHASE);
      expect(response.body).toHaveProperty('status', PaymentStatus.COMPLETED);
      expect(response.body).toHaveProperty('amount', 39900);
    });

    it('should fail for non-existent payment', async () => {
      const fakeUuid = '00000000-0000-0000-0000-000000000000';

      await request(app.getHttpServer())
        .get(`${API_PREFIX}/payments/${fakeUuid}`)
        .set('Authorization', `Bearer ${testUserToken}`)
        .expect(404);
    });

    it('should fail without authentication', async () => {
      await request(app.getHttpServer())
        .get(`${API_PREFIX}/payments/${testPayment.id}`)
        .expect(401);
    });

    it('should fail for invalid UUID format', async () => {
      await request(app.getHttpServer())
        .get(`${API_PREFIX}/payments/invalid-uuid`)
        .set('Authorization', `Bearer ${testUserToken}`)
        .expect(400);
    });
  });

  describe('GET /payments', () => {
    beforeEach(async () => {
      // Create multiple payments for pagination testing
      const payments = [
        {
          userId: testUser.id,
          type: PaymentType.CREDIT_PURCHASE,
          status: PaymentStatus.COMPLETED,
          amount: 9900,
          currency: 'KRW',
          description: 'Credit purchase 1',
          gateway: 'tosspayments',
          refundedAmount: 0,
          completedAt: new Date(Date.now() - 3 * 24 * 60 * 60 * 1000),
        },
        {
          userId: testUser.id,
          type: PaymentType.CREDIT_PURCHASE,
          status: PaymentStatus.COMPLETED,
          amount: 69900,
          currency: 'KRW',
          description: 'Credit purchase 2',
          gateway: 'tosspayments',
          refundedAmount: 0,
          completedAt: new Date(Date.now() - 2 * 24 * 60 * 60 * 1000),
        },
        {
          userId: testUser.id,
          type: PaymentType.SUBSCRIPTION,
          status: PaymentStatus.PENDING,
          amount: 29000,
          currency: 'KRW',
          description: 'Subscription payment',
          gateway: 'tosspayments',
          refundedAmount: 0,
        },
      ];

      for (const paymentData of payments) {
        const payment = paymentRepository.create(paymentData);
        await paymentRepository.save(payment);
      }
    });

    it('should list user payments with pagination', async () => {
      const response = await request(app.getHttpServer())
        .get(`${API_PREFIX}/payments`)
        .set('Authorization', `Bearer ${testUserToken}`)
        .query({ page: 1, limit: 10 })
        .expect(200);

      expect(response.body).toHaveProperty('items');
      expect(response.body).toHaveProperty('total');
      expect(response.body).toHaveProperty('page', 1);
      expect(response.body).toHaveProperty('limit', 10);
      expect(response.body).toHaveProperty('totalPages');
      expect(response.body).toHaveProperty('totalAmount');
      expect(Array.isArray(response.body.items)).toBe(true);
    });

    it('should filter by payment status', async () => {
      const response = await request(app.getHttpServer())
        .get(`${API_PREFIX}/payments`)
        .set('Authorization', `Bearer ${testUserToken}`)
        .query({ status: PaymentStatus.COMPLETED })
        .expect(200);

      expect(response.body.items.every((p: any) => p.status === PaymentStatus.COMPLETED)).toBe(
        true,
      );
    });

    it('should filter by payment type', async () => {
      const response = await request(app.getHttpServer())
        .get(`${API_PREFIX}/payments`)
        .set('Authorization', `Bearer ${testUserToken}`)
        .query({ type: PaymentType.CREDIT_PURCHASE })
        .expect(200);

      expect(response.body.items.every((p: any) => p.type === PaymentType.CREDIT_PURCHASE)).toBe(
        true,
      );
    });

    it('should filter by date range', async () => {
      const startDate = new Date(Date.now() - 5 * 24 * 60 * 60 * 1000).toISOString();
      const endDate = new Date().toISOString();

      const response = await request(app.getHttpServer())
        .get(`${API_PREFIX}/payments`)
        .set('Authorization', `Bearer ${testUserToken}`)
        .query({ startDate, endDate })
        .expect(200);

      expect(response.body.items.length).toBeGreaterThan(0);
    });

    it('should respect limit parameter', async () => {
      const response = await request(app.getHttpServer())
        .get(`${API_PREFIX}/payments`)
        .set('Authorization', `Bearer ${testUserToken}`)
        .query({ limit: 2 })
        .expect(200);

      expect(response.body.items.length).toBeLessThanOrEqual(2);
    });

    it('should fail without authentication', async () => {
      await request(app.getHttpServer()).get(`${API_PREFIX}/payments`).expect(401);
    });
  });

  describe('POST /payments/refund', () => {
    it('should process full refund', async () => {
      const refundDto = {
        paymentId: testPayment.id,
        reason: 'Customer requested refund',
      };

      // Mock TossPayments service
      jest.spyOn(tossPaymentsService, 'cancelPayment').mockResolvedValue({
        paymentKey: 'test-payment-key',
        status: 'CANCELED',
        cancels: [
          {
            cancelAmount: 39900,
            cancelReason: 'Customer requested refund',
            canceledAt: new Date().toISOString(),
          },
        ],
      } as any);

      const response = await request(app.getHttpServer())
        .post(`${API_PREFIX}/payments/refund`)
        .set('Authorization', `Bearer ${testUserToken}`)
        .send(refundDto)
        .expect(200);

      expect(response.body).toHaveProperty('id', testPayment.id);
      expect(response.body).toHaveProperty('status', PaymentStatus.REFUNDED);
      expect(response.body.refundedAmount).toBeGreaterThan(0);

      jest.restoreAllMocks();
    });

    it('should process partial refund', async () => {
      const refundDto = {
        paymentId: testPayment.id,
        amount: 20000,
        reason: 'Partial refund requested',
      };

      jest.spyOn(tossPaymentsService, 'cancelPayment').mockResolvedValue({
        paymentKey: 'test-payment-key',
        status: 'PARTIAL_CANCELED',
        cancels: [
          {
            cancelAmount: 20000,
            cancelReason: 'Partial refund requested',
            canceledAt: new Date().toISOString(),
          },
        ],
      } as any);

      const response = await request(app.getHttpServer())
        .post(`${API_PREFIX}/payments/refund`)
        .set('Authorization', `Bearer ${testUserToken}`)
        .send(refundDto)
        .expect(200);

      expect(response.body).toHaveProperty('refundedAmount', 20000);
      expect(response.body).toHaveProperty('status', PaymentStatus.COMPLETED); // Still completed, not fully refunded

      jest.restoreAllMocks();
    });

    it('should fail for non-existent payment', async () => {
      const fakeUuid = '00000000-0000-0000-0000-000000000000';
      const refundDto = {
        paymentId: fakeUuid,
        reason: 'Test refund',
      };

      await request(app.getHttpServer())
        .post(`${API_PREFIX}/payments/refund`)
        .set('Authorization', `Bearer ${testUserToken}`)
        .send(refundDto)
        .expect(404);
    });

    it('should fail for pending payment', async () => {
      const pendingPayment = paymentRepository.create({
        userId: testUser.id,
        type: PaymentType.CREDIT_PURCHASE,
        status: PaymentStatus.PENDING,
        amount: 39900,
        currency: 'KRW',
        description: 'Pending payment',
        gateway: 'tosspayments',
        refundedAmount: 0,
      });
      await paymentRepository.save(pendingPayment);

      const refundDto = {
        paymentId: pendingPayment.id,
        reason: 'Test refund',
      };

      await request(app.getHttpServer())
        .post(`${API_PREFIX}/payments/refund`)
        .set('Authorization', `Bearer ${testUserToken}`)
        .send(refundDto)
        .expect(400);
    });

    it('should fail without authentication', async () => {
      const refundDto = {
        paymentId: testPayment.id,
        reason: 'Test refund',
      };

      await request(app.getHttpServer())
        .post(`${API_PREFIX}/payments/refund`)
        .send(refundDto)
        .expect(401);
    });

    it('should fail for amount exceeding payment amount', async () => {
      const refundDto = {
        paymentId: testPayment.id,
        amount: 100000, // More than original payment
        reason: 'Test refund',
      };

      jest.spyOn(tossPaymentsService, 'cancelPayment').mockResolvedValue({} as any);

      await request(app.getHttpServer())
        .post(`${API_PREFIX}/payments/refund`)
        .set('Authorization', `Bearer ${testUserToken}`)
        .send(refundDto)
        .expect(400);

      jest.restoreAllMocks();
    });
  });

  describe('GET /payments/billing-summary', () => {
    beforeEach(async () => {
      // Create some payment history
      const payments = [
        {
          userId: testUser.id,
          type: PaymentType.CREDIT_PURCHASE,
          status: PaymentStatus.COMPLETED,
          amount: 9900,
          currency: 'KRW',
          description: 'Credit purchase 1',
          gateway: 'tosspayments',
          refundedAmount: 0,
          completedAt: new Date(Date.now() - 60 * 24 * 60 * 60 * 1000), // 2 months ago
        },
        {
          userId: testUser.id,
          type: PaymentType.CREDIT_PURCHASE,
          status: PaymentStatus.COMPLETED,
          amount: 39900,
          currency: 'KRW',
          description: 'Credit purchase 2',
          gateway: 'tosspayments',
          refundedAmount: 0,
          completedAt: new Date(), // This month
        },
      ];

      for (const paymentData of payments) {
        const payment = paymentRepository.create(paymentData);
        await paymentRepository.save(payment);
      }
    });

    it('should return billing summary', async () => {
      const response = await request(app.getHttpServer())
        .get(`${API_PREFIX}/payments/billing-summary`)
        .set('Authorization', `Bearer ${testUserToken}`)
        .expect(200);

      expect(response.body).toHaveProperty('totalSpent');
      expect(response.body).toHaveProperty('thisMonthSpent');
      expect(response.body).toHaveProperty('paymentCount');
      expect(response.body).toHaveProperty('recentPayments');
      expect(Array.isArray(response.body.recentPayments)).toBe(true);
    });

    it('should calculate total spent correctly', async () => {
      const response = await request(app.getHttpServer())
        .get(`${API_PREFIX}/payments/billing-summary`)
        .set('Authorization', `Bearer ${testUserToken}`)
        .expect(200);

      expect(response.body.totalSpent).toBeGreaterThan(0);
    });

    it('should calculate this month spent', async () => {
      const response = await request(app.getHttpServer())
        .get(`${API_PREFIX}/payments/billing-summary`)
        .set('Authorization', `Bearer ${testUserToken}`)
        .expect(200);

      expect(response.body.thisMonthSpent).toBeGreaterThan(0);
    });

    it('should limit recent payments to 5', async () => {
      const response = await request(app.getHttpServer())
        .get(`${API_PREFIX}/payments/billing-summary`)
        .set('Authorization', `Bearer ${testUserToken}`)
        .expect(200);

      expect(response.body.recentPayments.length).toBeLessThanOrEqual(5);
    });

    it('should fail without authentication', async () => {
      await request(app.getHttpServer()).get(`${API_PREFIX}/payments/billing-summary`).expect(401);
    });
  });

  describe('POST /payments/webhook/tosspayments', () => {
    it('should accept webhook without authentication (public endpoint)', async () => {
      const getPaymentSpy = jest.spyOn(tossPaymentsService, 'getPayment').mockResolvedValue({
        paymentKey: 'test-payment-key',
        orderId: 'order-test-123',
        status: 'DONE',
      } as any);
      const webhookDto = {
        eventType: 'PAYMENT_STATUS_CHANGED',
        data: {
          paymentKey: 'test-payment-key',
          orderId: 'order-test-123',
          status: 'DONE',
        },
      };

      const response = await request(app.getHttpServer())
        .post(`${API_PREFIX}/payments/webhook/tosspayments`)
        .send(webhookDto)
        .expect(200);

      expect(response.body).toHaveProperty('success', true);
      expect(getPaymentSpy).toHaveBeenCalledWith('test-payment-key');
    });

    it('should handle PAYMENT_STATUS_CHANGED event after re-querying TossPayments', async () => {
      const getPaymentSpy = jest.spyOn(tossPaymentsService, 'getPayment').mockResolvedValue({
        paymentKey: 'payment-test-123',
        orderId: 'order-test-123',
        status: 'CANCELED',
      } as any);
      const webhookDto = {
        eventType: 'PAYMENT_STATUS_CHANGED',
        data: {
          paymentKey: 'payment-test-123',
          orderId: 'order-test-123',
          status: 'CANCELED',
        },
      };

      const response = await request(app.getHttpServer())
        .post(`${API_PREFIX}/payments/webhook/tosspayments`)
        .send(webhookDto)
        .expect(200);

      expect(response.body).toHaveProperty('success', true);
      expect(getPaymentSpy).toHaveBeenCalledWith('payment-test-123');
    });

    it('should reject signed non-general event without raw body', async () => {
      const webhookDto = {
        eventType: 'BILLING_EXECUTED',
        data: {
          billingKey: 'test-billing-key',
          amount: 29000,
        },
      };

      await request(app.getHttpServer())
        .post(`${API_PREFIX}/payments/webhook/tosspayments`)
        .send(webhookDto)
        .expect(400);
    });

    it('should reject unknown signed event types without raw body', async () => {
      const webhookDto = {
        eventType: 'UNKNOWN_EVENT',
        data: {},
      };

      await request(app.getHttpServer())
        .post(`${API_PREFIX}/payments/webhook/tosspayments`)
        .send(webhookDto)
        .expect(400);
    });
  });
});
