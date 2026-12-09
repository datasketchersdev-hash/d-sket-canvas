import { Test, TestingModule } from '@nestjs/testing';

import { CreditEventListener } from '../credit.listener';
import { CreditService } from '../credit.service';
import {
  PaymentCompletedEvent,
  PaymentRefundedEvent,
  SubscriptionCreatedEvent,
  SubscriptionPlanChangedEvent,
  SubscriptionRenewedEvent,
} from '../../../common/events';
import { PaymentType, PaymentStatus, PlanType } from '../../../entities';
import { SubscriptionStatus } from '../../../entities/subscription.entity';

/**
 * CreditEventListener 테스트
 *
 * 결제/구독 이벤트 → 크레딧 지급/차감 연동을 검증합니다.
 */
describe('CreditEventListener', () => {
  let listener: CreditEventListener;
  let creditService: any;

  beforeEach(async () => {
    creditService = {
      addCredits: jest.fn().mockResolvedValue({ id: 'tx-1', amount: 100 }),
      deductCredits: jest.fn().mockResolvedValue({ id: 'tx-2', amount: -50 }),
      getBalance: jest.fn().mockResolvedValue(200),
      initializeCredits: jest.fn().mockResolvedValue(undefined),
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [CreditEventListener, { provide: CreditService, useValue: creditService }],
    }).compile();

    listener = module.get<CreditEventListener>(CreditEventListener);
  });

  describe('handlePaymentCompleted', () => {
    it('CREDIT_PURCHASE 결제 완료 시 크레딧을 지급해야 한다', async () => {
      const event = new PaymentCompletedEvent({
        userId: 'user-1',
        paymentId: 'pay-1',
        type: PaymentType.CREDIT_PURCHASE,
        status: PaymentStatus.COMPLETED,
        credits: 500,
        amount: 29000,
        timestamp: new Date(),
      });

      await listener.handlePaymentCompleted(event);

      expect(creditService.addCredits).toHaveBeenCalledWith(
        'user-1',
        500,
        expect.stringContaining('purchase'),
        undefined,
        expect.objectContaining({ paymentId: 'pay-1' }),
      );
    });

    it('CREDIT_PURCHASE가 아닌 결제는 무시해야 한다', async () => {
      const event = new PaymentCompletedEvent({
        userId: 'user-1',
        paymentId: 'pay-2',
        type: PaymentType.SUBSCRIPTION,
        status: PaymentStatus.COMPLETED,
        credits: 0,
        amount: 29000,
        timestamp: new Date(),
      });

      await listener.handlePaymentCompleted(event);

      expect(creditService.addCredits).not.toHaveBeenCalled();
    });

    it('credits가 0이면 무시해야 한다', async () => {
      const event = new PaymentCompletedEvent({
        userId: 'user-1',
        paymentId: 'pay-3',
        type: PaymentType.CREDIT_PURCHASE,
        status: PaymentStatus.COMPLETED,
        credits: 0,
        amount: 0,
        timestamp: new Date(),
      });

      await listener.handlePaymentCompleted(event);

      expect(creditService.addCredits).not.toHaveBeenCalled();
    });
  });

  describe('handlePaymentRefunded', () => {
    it('환불 시 비례 크레딧을 차감해야 한다', async () => {
      creditService.getBalance!.mockResolvedValue(300);

      const event = new PaymentRefundedEvent({
        userId: 'user-1',
        paymentId: 'pay-1',
        type: PaymentType.CREDIT_PURCHASE,
        status: PaymentStatus.REFUNDED,
        amount: 29000,
        refundAmount: 14500, // 50%
        reason: 'User requested',
        metadata: { creditsPurchased: 500 },
        timestamp: new Date(),
      });

      await listener.handlePaymentRefunded(event);

      // 500 * (14500 / 29000) = 250, min(250, 300) = 250
      expect(creditService.deductCredits).toHaveBeenCalledWith(
        'user-1',
        250,
        expect.any(String),
        expect.objectContaining({ paymentId: 'pay-1' }),
      );
    });

    it('잔액보다 환불 크레딧이 많으면 잔액만큼만 차감해야 한다', async () => {
      creditService.getBalance!.mockResolvedValue(100);

      const event = new PaymentRefundedEvent({
        userId: 'user-1',
        paymentId: 'pay-1',
        type: PaymentType.CREDIT_PURCHASE,
        status: PaymentStatus.REFUNDED,
        amount: 29000,
        refundAmount: 29000, // 100%
        reason: 'Full refund',
        metadata: { creditsPurchased: 500 },
        timestamp: new Date(),
      });

      await listener.handlePaymentRefunded(event);

      // 500 * (29000/29000) = 500, min(500, 100) = 100
      expect(creditService.deductCredits).toHaveBeenCalledWith(
        'user-1',
        100,
        expect.any(String),
        expect.objectContaining({ actualDeduction: 100 }),
      );
    });

    it('잔액이 0이면 차감을 건너뛰어야 한다', async () => {
      creditService.getBalance!.mockResolvedValue(0);

      const event = new PaymentRefundedEvent({
        userId: 'user-1',
        paymentId: 'pay-1',
        type: PaymentType.CREDIT_PURCHASE,
        status: PaymentStatus.REFUNDED,
        amount: 29000,
        refundAmount: 29000,
        reason: 'Full refund',
        metadata: { creditsPurchased: 500 },
        timestamp: new Date(),
      });

      await listener.handlePaymentRefunded(event);

      expect(creditService.deductCredits).not.toHaveBeenCalled();
    });
  });

  describe('handleSubscriptionCreated', () => {
    it('구독 생성 시 월간 크레딧을 지급해야 한다', async () => {
      const event = new SubscriptionCreatedEvent({
        subscriptionId: 'sub-1',
        userId: 'user-1',
        status: SubscriptionStatus.ACTIVE,
        planType: PlanType.PRO,
        monthlyCredits: 1000,
        timestamp: new Date(),
      });

      await listener.handleSubscriptionCreated(event);

      expect(creditService.addCredits).toHaveBeenCalledWith(
        'user-1',
        1000,
        expect.stringContaining('pro'),
        undefined,
        expect.objectContaining({ planType: PlanType.PRO }),
      );
    });

    it('monthlyCredits가 0이면 지급하지 않아야 한다', async () => {
      const event = new SubscriptionCreatedEvent({
        subscriptionId: 'sub-2',
        userId: 'user-1',
        status: SubscriptionStatus.ACTIVE,
        planType: PlanType.FREE,
        monthlyCredits: 0,
        timestamp: new Date(),
      });

      await listener.handleSubscriptionCreated(event);

      expect(creditService.addCredits).not.toHaveBeenCalled();
    });
  });

  describe('handleSubscriptionPlanChanged', () => {
    it('업그레이드 시 차액 크레딧을 지급해야 한다', async () => {
      const event = new SubscriptionPlanChangedEvent({
        subscriptionId: 'sub-1',
        userId: 'user-1',
        status: SubscriptionStatus.ACTIVE,
        planType: PlanType.ENTERPRISE,
        oldPlanType: PlanType.PRO,
        newPlanType: PlanType.ENTERPRISE,
        creditsDiff: 4000, // 5000 - 1000
        timestamp: new Date(),
      });

      await listener.handleSubscriptionPlanChanged(event);

      expect(creditService.addCredits).toHaveBeenCalledWith(
        'user-1',
        4000,
        expect.stringContaining('upgrade'),
        undefined,
        expect.objectContaining({ oldPlanType: PlanType.PRO, newPlanType: PlanType.ENTERPRISE }),
      );
    });

    it('다운그레이드(creditsDiff <= 0)시에는 크레딧을 차감하지 않아야 한다', async () => {
      const event = new SubscriptionPlanChangedEvent({
        subscriptionId: 'sub-1',
        userId: 'user-1',
        status: SubscriptionStatus.ACTIVE,
        planType: PlanType.PRO,
        oldPlanType: PlanType.ENTERPRISE,
        newPlanType: PlanType.PRO,
        creditsDiff: -4000,
        timestamp: new Date(),
      });

      await listener.handleSubscriptionPlanChanged(event);

      expect(creditService.addCredits).not.toHaveBeenCalled();
      expect(creditService.deductCredits).not.toHaveBeenCalled();
    });
  });

  describe('handleUserRegistered', () => {
    it('#1009: 신규 가입 시 100 웰컴 크레딧을 초기화해야 한다', async () => {
      await listener.handleUserRegistered({ userId: 'user-new' });

      expect(creditService.initializeCredits).toHaveBeenCalledWith('user-new');
    });

    it('#1009: referralCode가 있어도 initializeCredits를 호출해야 한다', async () => {
      await listener.handleUserRegistered({ userId: 'user-new', referralCode: 'REF123' });

      expect(creditService.initializeCredits).toHaveBeenCalledWith('user-new');
    });

    it('#1009: initializeCredits 실패 시 에러를 삼켜야 한다 (이벤트 버스 중단 방지)', async () => {
      creditService.initializeCredits.mockRejectedValue(new Error('DB timeout'));

      await expect(listener.handleUserRegistered({ userId: 'user-new' })).resolves.not.toThrow();
    });
  });

  describe('handleSubscriptionRenewed', () => {
    it('갱신 시 월간 크레딧을 지급해야 한다', async () => {
      const event = new SubscriptionRenewedEvent({
        subscriptionId: 'sub-1',
        userId: 'user-1',
        status: SubscriptionStatus.ACTIVE,
        planType: PlanType.PRO,
        monthlyCredits: 1000,
        periodEnd: new Date(Date.now() + 30 * 86400000),
        timestamp: new Date(),
      });

      await listener.handleSubscriptionRenewed(event);

      expect(creditService.addCredits).toHaveBeenCalledWith(
        'user-1',
        1000,
        expect.stringContaining('renewal'),
        undefined,
        expect.objectContaining({ planType: PlanType.PRO }),
      );
    });
  });
});
