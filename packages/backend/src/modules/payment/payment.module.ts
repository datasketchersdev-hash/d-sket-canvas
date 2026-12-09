import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { ConfigModule } from '@nestjs/config';
import { PaymentController } from './payment.controller';
import { PaymentService } from './payment.service';
import { TossPaymentsService } from './tosspayments.service';
import { ReconciliationController } from './reconciliation.controller';
import { ReconciliationService } from './reconciliation.service';
import { PaymentCreditReconciliationHelper } from './reconciliation.helper';
import { PaymentHistoryScheduler } from './payment-history.scheduler';
import { Payment } from '../../entities';
import { PaymentHistoryArchive } from '../../entities/payment-history-archive.entity';
import { User } from '../../entities/user.entity';
import { Credit } from '../../entities/credit.entity';
import { CreditTransaction } from '../../entities/credit-transaction.entity';
import { SubscriptionModule } from '../subscription/subscription.module';
import {
  TypeOrmPaymentRepository,
  PAYMENT_REPOSITORY,
  TypeOrmPaymentUserRepository,
  PAYMENT_USER_REPOSITORY,
  TypeOrmPaymentCreditRepository,
  PAYMENT_CREDIT_REPOSITORY,
  TypeOrmPaymentCreditTransactionRepository,
  PAYMENT_CREDIT_TRANSACTION_REPOSITORY,
} from './repositories';

/**
 * Payment Module
 *
 * This module handles all payment-related functionality including:
 * - Credit package purchases
 * - TossPayments integration
 * - Payment history and billing
 * - Refund processing
 *
 * @remarks
 * Payment flow:
 * 1. Frontend calls /payments/initiate to get checkout URL
 * 2. User completes payment on TossPayments
 * 3. TossPayments redirects to success URL
 * 4. Frontend calls /payments/verify to confirm payment
 * 5. PaymentService emits payment.completed event
 * 6. CreditModule listens and grants credits automatically
 *
 * Event-driven approach:
 * - Emits payment.completed events when payment succeeds
 * - Emits payment.refunded events when payment is refunded
 * - CreditModule listens to these events and handles credit operations
 * - Eliminates direct dependency on CreditModule
 */
@Module({
  imports: [
    ConfigModule,
    TypeOrmModule.forFeature([Payment, PaymentHistoryArchive, User, Credit, CreditTransaction]),
    SubscriptionModule,
  ],
  controllers: [PaymentController, ReconciliationController],
  providers: [
    PaymentService,
    TossPaymentsService,
    ReconciliationService,
    PaymentCreditReconciliationHelper,
    PaymentHistoryScheduler,
    // Repository providers (P0 Step 6)
    TypeOrmPaymentRepository,
    { provide: PAYMENT_REPOSITORY, useExisting: TypeOrmPaymentRepository },
    TypeOrmPaymentUserRepository,
    { provide: PAYMENT_USER_REPOSITORY, useExisting: TypeOrmPaymentUserRepository },
    TypeOrmPaymentCreditRepository,
    { provide: PAYMENT_CREDIT_REPOSITORY, useExisting: TypeOrmPaymentCreditRepository },
    TypeOrmPaymentCreditTransactionRepository,
    { provide: PAYMENT_CREDIT_TRANSACTION_REPOSITORY, useExisting: TypeOrmPaymentCreditTransactionRepository },
  ],
  exports: [PaymentService, TossPaymentsService, ReconciliationService],
})
export class PaymentModule {}
