import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { ConfigModule } from '@nestjs/config';
import { SubscriptionController } from './subscription.controller';
import { SubscriptionService } from './subscription.service';
import { SubscriptionScheduler } from './subscription.scheduler';
import { PlanLimitService } from './plan-limit.service';
import { PlanCheckService } from './plan-check.service';
import { SubscriptionSchedulerService } from './subscription-scheduler.service';
import { Subscription, SubscriptionPlan } from '../../entities';
import { CreditModule } from '../credit/credit.module';
import {
  SUBSCRIPTION_REPOSITORY,
  SUBSCRIPTION_PLAN_REPOSITORY,
  TypeOrmSubscriptionRepository,
  TypeOrmSubscriptionPlanRepository,
} from './repositories';

/**
 * Subscription Module
 *
 * This module handles all subscription-related functionality including:
 * - Subscription plan management
 * - User subscription lifecycle (create, upgrade, downgrade, cancel)
 * - Subscription renewal and expiration
 *
 * @remarks
 * Plans available:
 * - Free: 100 credits/month, basic features
 * - Pro: 500 credits/month, team collaboration
 * - Enterprise: 2000 credits/month, full features
 *
 * Event-driven approach:
 * - Emits subscription.created events when subscription is created
 * - Emits subscription.renewed events when subscription renews
 * - Emits subscription.plan_changed events when plan changes
 * - Emits subscription.cancelled events when subscription is cancelled
 * - Emits subscription.expired events when subscription expires
 * - CreditModule listens to these events and handles credit operations
 * - Eliminates direct dependency on CreditModule
 */
// ScheduleModule.forRoot() is registered globally in AppModule.
// Do NOT call it again here to avoid duplicate scheduler initialization.
@Module({
  imports: [ConfigModule, TypeOrmModule.forFeature([Subscription, SubscriptionPlan]), CreditModule],
  controllers: [SubscriptionController],
  providers: [
    { provide: SUBSCRIPTION_REPOSITORY, useClass: TypeOrmSubscriptionRepository },
    { provide: SUBSCRIPTION_PLAN_REPOSITORY, useClass: TypeOrmSubscriptionPlanRepository },
    SubscriptionService,
    SubscriptionScheduler,
    PlanLimitService,
    PlanCheckService,
    SubscriptionSchedulerService,
  ],
  exports: [SubscriptionService, PlanLimitService, PlanCheckService],
})
export class SubscriptionModule {}
