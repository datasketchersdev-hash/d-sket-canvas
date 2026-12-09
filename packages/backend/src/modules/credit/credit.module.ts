import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { CreditController } from './credit.controller';
import { CreditService } from './credit.service';
import { CreditEventListener } from './credit.listener';
import { User } from '../../entities/user.entity';
import { CreditTransaction } from '../../entities/credit-transaction.entity';
import { Subscription } from '../../entities/subscription.entity';
import {
  CREDIT_USER_REPOSITORY,
  CREDIT_TRANSACTION_REPOSITORY,
  CREDIT_SUBSCRIPTION_REPOSITORY,
  TypeOrmCreditUserRepository,
  TypeOrmCreditTransactionRepository,
  TypeOrmCreditSubscriptionRepository,
} from './repositories';

/**
 * Credit Module
 *
 * This module handles all credit-related functionality including:
 * - Credit balance management
 * - Transaction history tracking
 * - Usage statistics and analytics
 * - Tier/subscription management
 * - Event-driven credit operations (via CreditEventListener)
 *
 * @remarks
 * The module provides:
 * - RESTful API endpoints via CreditController
 * - Business logic via CreditService
 * - Event listeners for payment and subscription events
 *
 * Event-driven approach:
 * - Listens to payment.completed events to grant credits
 * - Listens to payment.refunded events to deduct credits
 * - Listens to subscription events to manage monthly credits
 * - Eliminates circular dependencies with Payment/Subscription modules
 *
 * In production, additional entities should be created:
 * - CreditTransaction entity for persistent transaction storage
 * - CreditPurchase entity for purchase/refund tracking
 * - Subscription entity for tier management
 */
@Module({
  imports: [TypeOrmModule.forFeature([User, CreditTransaction, Subscription])],
  controllers: [CreditController],
  providers: [
    { provide: CREDIT_USER_REPOSITORY, useClass: TypeOrmCreditUserRepository },
    { provide: CREDIT_TRANSACTION_REPOSITORY, useClass: TypeOrmCreditTransactionRepository },
    { provide: CREDIT_SUBSCRIPTION_REPOSITORY, useClass: TypeOrmCreditSubscriptionRepository },
    CreditService,
    CreditEventListener,
  ],
  exports: [CreditService],
})
export class CreditModule {}
