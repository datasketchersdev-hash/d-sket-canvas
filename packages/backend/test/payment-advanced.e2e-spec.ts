import { randomUUID } from 'node:crypto';
import { Test, TestingModule } from '@nestjs/testing';
import { INestApplication, ValidationPipe } from '@nestjs/common';
import request = require('supertest');
import { getRepositoryToken } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { AppModule } from '../src/app.module';
import { Payment, PaymentStatus, PaymentType, PaymentMethod } from '../src/entities/payment.entity';
import { User } from '../src/entities/user.entity';
import { Credit } from '../src/entities/credit.entity';
import { AuthService } from '../src/modules/auth/auth.service';
import { CreditTransaction } from '../src/entities/credit-transaction.entity';
import { TossPaymentsService } from '../src/modules/payment/tosspayments.service';

/**
 * Advanced Payment Integration Tests (E2E)
 *
 * Tests for advanced payment flows including:
 * - Payment refunds (full and partial)
 * - Webhook handling
 * - Payment history with pagination
 * - Duplicate payment prevention
 * - Credit ledger tracking
 * - Subscription management
 */
describe('Payment Advanced (e2e)', () => {
  let app: INestApplication;
  let paymentRepository: Repository<Payment>;
  let userRepository: Repository<User>;
  let creditRepository: Repository<Credit>;
  let transactions: Repository<CreditTransaction>;
  let tossPaymentsService: TossPaymentsService;

  const API_PREFIX = '/api/v1';

  let testUser: User;
  let testUserToken: string;
  let completedPayment: Payment;

  beforeAll(async () => {
    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    })
      .overrideProvider(TossPaymentsService)
      .useValue({ confirmPayment: jest.fn(), cancelPayment: jest.fn(), getPayment: jest.fn(), validateWebhookSignature: jest.fn() })
      .compile();
    app = moduleFixture.createNestApplication({ rawBody: true });
    app.setGlobalPrefix('api/v1');
    app.useGlobalPipes(
      new ValidationPipe({
        transform: true,
        transformOptions: { enableImplicitConversion: true },
      }),
    );

    await app.init();

    paymentRepository = moduleFixture.get<Repository<Payment>>(getRepositoryToken(Payment));
    userRepository = moduleFixture.get<Repository<User>>(getRepositoryToken(User));
    creditRepository = moduleFixture.get<Repository<Credit>>(getRepositoryToken(Credit));
    transactions = moduleFixture.get(getRepositoryToken(CreditTransaction));
    tossPaymentsService = moduleFixture.get<TossPaymentsService>(TossPaymentsService);
    const account = await moduleFixture.get(AuthService).register({
      email: `payment-advanced-${randomUUID()}@example.com`,
      name: 'Payment Advanced Test User',
      password: 'PaymentTest123!',
    });
    testUser = await userRepository.findOneByOrFail({ id: account.user.id });
    testUserToken = account.accessToken;

    completedPayment = await createCompletedPayment();
  });

  function createCompletedPayment(): Promise<Payment> {
    return paymentRepository.save(paymentRepository.create({
      userId: testUser.id,
      type: PaymentType.CREDIT_PURCHASE,
      status: PaymentStatus.COMPLETED,
      amount: 39900,
      currency: 'KRW',
      description: 'Credit purchase: 500 credits (+50 bonus)',
      externalOrderId: `order-refund-test-${randomUUID()}`,
      externalPaymentId: `payment-refund-test-${randomUUID()}`,
      gateway: 'tosspayments',
      method: PaymentMethod.CARD,
      refundedAmount: 0,
      metadata: {
        creditsPurchased: 550,
        paymentKey: 'test-payment-key',
        receiptUrl: 'https://receipt.example.com/test',
      },
      completedAt: new Date(),
    }));
  }

  afterAll(async () => {
    // Cleanup
    try {
      if (testUser) {
        await paymentRepository.delete({ userId: testUser.id });
        await creditRepository.delete({ userId: testUser.id });
        await userRepository.delete(testUser.id);
      }
    } finally {
      await app?.close();
    }
  });

  describe('POST /payments/refund', () => {
    let payment: Payment;
    beforeEach(async () => { payment = await createCompletedPayment(); });

    const refund = (amount: number) => request(app.getHttpServer())
      .post(`${API_PREFIX}/payments/refund`)
      .set('Authorization', `Bearer ${testUserToken}`)
      .send({ paymentId: payment.id, amount, reason: 'Test refund' });

    it('records full refunds and prevents a second refund of a settled payment', async () => {
      const { body } = await refund(payment.amount).expect(200);
      expect(body).toMatchObject({ id: payment.id, refundedAmount: payment.amount, status: PaymentStatus.REFUNDED });
      await refund(payment.amount).expect(400);
    });

    it('persists partial refunds and the refund ledger entry', async () => {
      const partial = 5000;
      const { body } = await refund(partial).expect(200);
      expect(body).toMatchObject({ id: payment.id, amount: payment.amount, refundedAmount: partial });
      const updated = await paymentRepository.findOneByOrFail({ id: payment.id });
      expect(updated.refundedAmount).toBe(partial);
      expect(updated.metadata?.history).toEqual(expect.arrayContaining([
        expect.objectContaining({ event: 'refunded', payload: { amount: partial, reason: 'Test refund' } }),
      ]));
    });

    it('rejects a pending payment and an amount greater than the available balance', async () => {
      await refund(payment.amount + 1).expect(400);
      await paymentRepository.update(payment.id, { status: PaymentStatus.PENDING });
      await refund(payment.amount).expect(400);
      expect((await paymentRepository.findOneByOrFail({ id: payment.id })).refundedAmount).toBe(0);
    });
  });

  describe('POST /payments/webhook/tosspayments', () => {
    const webhook = (eventType: string, data: Record<string, unknown>) =>
      request(app.getHttpServer()).post(`${API_PREFIX}/payments/webhook/tosspayments`).send({ eventType, data });

    it.each([
      ['DONE', PaymentStatus.COMPLETED],
      ['CANCELED', PaymentStatus.REFUNDED],
      ['EXPIRED', PaymentStatus.CANCELED],
    ])('applies provider status %s once across duplicate deliveries', async (status, expected) => {
      const payment = await createCompletedPayment();
      const paymentKey = payment.externalPaymentId!;
      jest.mocked(tossPaymentsService.getPayment).mockResolvedValue({
        status, paymentKey, orderId: payment.externalOrderId!, orderName: payment.description,
        requestedAt: new Date().toISOString(), totalAmount: payment.amount,
        balanceAmount: payment.amount, suppliedAmount: payment.amount, vat: 0, method: '카드', version: '2022-11-16',
      });
      await webhook('PAYMENT_STATUS_CHANGED', { paymentKey }).expect(200, { success: true });
      await webhook('PAYMENT_STATUS_CHANGED', { paymentKey }).expect(200, { success: true });
      const updated = await paymentRepository.findOneByOrFail({ id: payment.id });
      expect(tossPaymentsService.getPayment).toHaveBeenCalledWith(paymentKey);
      expect(updated.status).toBe(expected);
      expect(updated.metadata?.history?.filter(entry => entry.event === 'status_changed')).toHaveLength(1);
      expect(updated.metadata?.history?.filter(entry => entry.event === 'webhook_duplicate')).toHaveLength(1);
    });

    it('rejects a signed-event type when its signature is missing', async () => {
      await webhook('BILLING_EXECUTED', { orderId: randomUUID() }).expect(401);
    });

    it.todo('checks a signed provider webhook against the credit ledger');
  });

  describe('GET /payments', () => {
    it('should retrieve payment history with pagination', async () => {
      const response = await request(app.getHttpServer())
        .get(`${API_PREFIX}/payments`)
        .set('Authorization', `Bearer ${testUserToken}`)
        .query({
          page: 1,
          limit: 10,
        })
        .expect(200);

      expect(response.body).toHaveProperty('items');
      expect(Array.isArray(response.body.items)).toBe(true);
      expect(response.body).toHaveProperty('page', 1);
      expect(response.body).toHaveProperty('limit', 10);
      expect(response.body).toHaveProperty('total');
    });

    it('filters the list by status and date range', async () => {
      const url = `${API_PREFIX}/payments`;
      const authorization = `Bearer ${testUserToken}`;
      const completed = await request(app.getHttpServer())
        .get(url).set('Authorization', authorization)
        .query({ status: PaymentStatus.COMPLETED }).expect(200);
      expect(completed.body.items.some((p: Payment) => p.id === completedPayment.id)).toBe(true);
      for (const row of completed.body.items) expect(row.status).toBe(PaymentStatus.COMPLETED);

      const past = await request(app.getHttpServer()).get(url).set('Authorization', authorization)
        .query({ startDate: '2000-01-01', endDate: '2000-12-31' }).expect(200);
      expect(past.body.items).toEqual([]);
    });

    it('orders recent payments first', async () => {
      const first = await createCompletedPayment();
      const last = await createCompletedPayment();
      const { body } = await request(app.getHttpServer()).get(`${API_PREFIX}/payments`)
        .set('Authorization', `Bearer ${testUserToken}`).query({ limit: 100 }).expect(200);
      const ids = body.items.map((p: Payment) => p.id);
      expect(ids).toContain(last.id);
      expect(ids.indexOf(first.id)).toBeGreaterThan(ids.indexOf(last.id));
    });

    it('should fail without authentication', async () => {
      await request(app.getHttpServer()).get(`${API_PREFIX}/payments`).expect(401);
    });
  });

  describe('GET /payments/billing-summary', () => {
    it('should retrieve billing summary', async () => {
      const response = await request(app.getHttpServer())
        .get(`${API_PREFIX}/payments/billing-summary`)
        .set('Authorization', `Bearer ${testUserToken}`)
        .expect(200);

      expect(response.body).toHaveProperty('totalSpent');
      expect(response.body).toHaveProperty('thisMonthSpent');
      expect(response.body).toHaveProperty('paymentCount');
      expect(response.body.recentPayments).toEqual(expect.any(Array));
    });

    it('omits upcoming billing for a user without a renewing subscription', async () => {
      const { body } = await request(app.getHttpServer())
        .get(`${API_PREFIX}/payments/billing-summary`)
        .set('Authorization', `Bearer ${testUserToken}`)
        .expect(200);
      expect(body).not.toHaveProperty('nextBillingDate');
      expect(body).not.toHaveProperty('nextBillingAmount');
    });
  });

  describe('Payment Validation Rules', () => {
    it('should enforce minimum payment amount', async () => {
      const response = await request(app.getHttpServer())
        .post(`${API_PREFIX}/payments/initiate`)
        .set('Authorization', `Bearer ${testUserToken}`)
        .send({
          type: PaymentType.CREDIT_PURCHASE,
          amount: 100, // Below minimum (typically 1000 KRW)
          credits: 10,
        });

      expect(response.status).toBe(400);
    });

    it('rejects an amount and credit count outside the available packages', async () => {
      const response = await request(app.getHttpServer())
        .post(`${API_PREFIX}/payments/initiate`)
        .set('Authorization', `Bearer ${testUserToken}`)
        .send({
          type: PaymentType.CREDIT_PURCHASE,
          amount: 100000000,
          credits: 1000000,
        });

      expect(response.status).toBe(400);
    });

    it('rejects an unrecognized purchase type', async () => {
      const response = await request(app.getHttpServer())
        .post(`${API_PREFIX}/payments/initiate`)
        .set('Authorization', `Bearer ${testUserToken}`)
        .send({
          type: 'UNKNOWN_PURCHASE',
          amount: 39900,
          credits: 500,
        });

      expect(response.status).toBe(400);
    });
  });

  describe('Credit Integration', () => {
    it('verifies a purchase and persists the credit balance and transaction', async () => {
      const amount = 9900;
      const credits = 100;
      const orderId = `credit-e2e-${randomUUID()}`;
      const paymentKey = `test-${randomUUID()}`;
      const pending = await paymentRepository.save(paymentRepository.create({
        userId: testUser.id,
        type: PaymentType.CREDIT_PURCHASE,
        status: PaymentStatus.PENDING,
        description: 'Credit balance test',
        externalOrderId: orderId,
        amount,
        metadata: { creditsPurchased: credits },
      }));
      const before = await userRepository.findOneByOrFail({ id: testUser.id });
      jest.spyOn(tossPaymentsService, 'confirmPayment').mockResolvedValueOnce({
        paymentKey, orderId, orderName: pending.description, status: 'DONE',
        requestedAt: new Date().toISOString(), totalAmount: amount, balanceAmount: amount,
        suppliedAmount: 9000, vat: 900, method: '카드', version: '2022-11-16',
      });

      const verified = await request(app.getHttpServer())
        .post(`${API_PREFIX}/payments/verify`)
        .set('Authorization', `Bearer ${testUserToken}`)
        .send({ paymentKey, orderId, amount })
        .expect(200);
      expect(verified.body).toMatchObject({ success: true, creditsAdded: credits });
      const storedPayment = await paymentRepository.findOneByOrFail({ id: pending.id });
      expect(storedPayment.method).toBe(PaymentMethod.CARD);

      // The credit listener commits its own transaction after verification.
      const deadline = Date.now() + 5000;
      let transaction: CreditTransaction | null;
      do {
        transaction = await transactions.createQueryBuilder('entry')
          .where('entry.userId = :userId', { userId: testUser.id })
          .andWhere("entry.metadata ->> 'paymentId' = :paymentId", { paymentId: pending.id })
          .getOne();
        if (transaction || Date.now() >= deadline) break;
        await new Promise(resolve => setTimeout(resolve, 50));
      } while (true);
      expect(transaction).toMatchObject({ amount: credits, balanceAfter: before.credits + credits });
      const after = await userRepository.findOneByOrFail({ id: testUser.id });
      expect(after.credits).toBe(before.credits + credits);
    });

    it.todo('checks package bonus amounts with a seeded bonus package');
    it.todo('checks balance overflow when the supported maximum credit balance is defined');
  });

  describe('Payment Security', () => {
    it('should not expose sensitive payment data', async () => {
      const response = await request(app.getHttpServer())
        .get(`${API_PREFIX}/payments`)
        .set('Authorization', `Bearer ${testUserToken}`)
        .expect(200);

      expect(response.body.items.length).toBeGreaterThan(0);
      response.body.items.forEach((payment: Record<string, unknown>) => {
        expect(payment).not.toHaveProperty('secretKey');
        expect(payment).not.toHaveProperty('apiKey');
        // Card number should be masked
        if (payment.cardNumber) {
          expect(payment.cardNumber).toMatch(/\*+.*\d{4}/);
        }
      });
    });

    it('rejects payment history requests with an invalid token', async () => {
      const response = await request(app.getHttpServer())
        .get(`${API_PREFIX}/payments`)
        .set('Authorization', `Bearer different-user-token`);

      expect(response.status).toBe(401);
    });

  });

  it.todo('checks the full payment audit trail across purchase, failure and refund');
  it.todo('checks dispute flagging, chargeback state and blocked actions when a dispute workflow is specified');

  describe('Subscription Management', () => {
    it.todo('verifies creation with a recurring payment provider fixture');

    it.todo('verifies cancellation on an active recurring subscription');

    it.todo('verifies plan changes on an active recurring subscription');

    it.todo('checks renewal handling with a declined recurring charge fixture');
  });

  describe('Payment Method Management', () => {
    it.todo('checks stored billing keys with an issued billing authorization fixture');

    it.todo('lists issued payment methods when saved-method endpoints become available');
    it.todo('sets a default method and deletes a saved method using an issued test billing key');
  });
});
