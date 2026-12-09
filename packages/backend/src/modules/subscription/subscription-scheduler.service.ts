import { Injectable, Logger, Inject } from '@nestjs/common';
import { Cron, CronExpression } from '@nestjs/schedule';
import { In, LessThanOrEqual } from 'typeorm';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { Subscription, SubscriptionStatus, PlanType, SubscriptionPlan } from '../../entities';
import { SubscriptionService } from './subscription.service';
import { RedisConfigService } from '../../common/config/redis.config';
import { runWithDistributedCronLock } from './distributed-cron-lock';
import {
  SUBSCRIPTION_REPOSITORY,
  SUBSCRIPTION_PLAN_REPOSITORY,
  ISubscriptionRepository,
  ISubscriptionPlanRepository,
} from './repositories';

/**
 * SubscriptionSchedulerService
 *
 * Cron-based scheduler for subscription lifecycle management:
 * - Hourly renewal: grants monthly credits on billing period rollover
 * - Hourly expiration (offset 30 min): expires cancelled/non-renewing subscriptions
 * - Concurrent execution guard: skips run if previous job is still in progress
 * - Failure handling: marks failed renewals as PAST_DUE for automatic retry next cycle
 * - Pending plan changes: applies scheduled downgrades before renewal
 */
@Injectable()
export class SubscriptionSchedulerService {
  private readonly logger = new Logger(SubscriptionSchedulerService.name);

  /** Guards against overlapping runs (single-instance deployment) */
  private isRenewalRunning = false;
  private isExpirationRunning = false;

  constructor(
    @Inject(SUBSCRIPTION_REPOSITORY)
    private readonly subscriptionRepository: ISubscriptionRepository,
    @Inject(SUBSCRIPTION_PLAN_REPOSITORY)
    private readonly planRepository: ISubscriptionPlanRepository,
    private readonly subscriptionService: SubscriptionService,
    private readonly eventEmitter: EventEmitter2,
    private readonly redisConfigService: RedisConfigService,
  ) {}

  /**
   * Process subscription renewals every hour at :00.
   *
   * Finds paid subscriptions whose billing period has ended and autoRenew is true,
   * then calls renewSubscription() which:
   *   1. Rolls the billing period forward by 1 month/year
   *   2. Emits SubscriptionRenewedEvent
   *   3. CreditEventListener.handleSubscriptionRenewed() grants monthly credits
   *
   * Failure handling: marks the subscription PAST_DUE so it is retried next hour.
   * PAST_DUE subscriptions are included in the renewal query intentionally.
   */
  @Cron(CronExpression.EVERY_HOUR)
  async handleRenewals(): Promise<void> {
    if (this.isRenewalRunning) {
      this.logger.warn('Renewal job is still running — skipping this cycle');
      return;
    }

    this.isRenewalRunning = true;
    try {
      await runWithDistributedCronLock(
        {
          redisConfigService: this.redisConfigService,
          logger: this.logger,
          key: 'subscription:cron:renewals',
          ttlSeconds: 3600,
          jobName: 'Renewal job',
        },
        () => this.processRenewals(),
      );
    } finally {
      this.isRenewalRunning = false;
    }
  }

  /**
   * Process subscription expirations every hour at :30.
   *
   * Offset from the renewal job so the two jobs don't compete for the same rows
   * in the same transaction window.
   *
   * Processes:
   *   - CANCELED subscriptions whose cancelAt date has passed
   *   - ACTIVE/PAST_DUE subscriptions with autoRenew=false whose period has ended
   *
   * After expiration, each user is downgraded to the FREE plan via
   * SubscriptionService.processExpiredSubscriptions().
   */
  @Cron('30 * * * *')
  async handleExpirations(): Promise<void> {
    if (this.isExpirationRunning) {
      this.logger.warn('Expiration job is still running — skipping this cycle');
      return;
    }

    this.isExpirationRunning = true;
    try {
      await runWithDistributedCronLock(
        {
          redisConfigService: this.redisConfigService,
          logger: this.logger,
          key: 'subscription:cron:expirations',
          ttlSeconds: 3600,
          jobName: 'Expiration job',
        },
        async () => {
          const count = await this.subscriptionService.processExpiredSubscriptions();
          if (count > 0) {
            this.logger.log(`Expiration cycle: ${count} subscription(s) expired`);
          }
        },
      );
    } catch (error) {
      this.logger.error(
        `Expiration cycle failed: ${error instanceof Error ? error.message : 'Unknown error'}`,
      );
    } finally {
      this.isExpirationRunning = false;
    }
  }

  // ---------------------------------------------------------------------------
  // Private helpers
  // ---------------------------------------------------------------------------

  private async processRenewals(): Promise<void> {
    const now = new Date();

    const candidates = await this.subscriptionRepository.findAll({
      where: {
        status: In([
          SubscriptionStatus.ACTIVE,
          SubscriptionStatus.PAST_DUE,
          SubscriptionStatus.TRIALING,
        ]),
        autoRenew: true,
        currentPeriodEnd: LessThanOrEqual(now),
      },
      relations: ['plan'],
    });

    // Filter out FREE plan — no credit grant needed on free rollover
    const subscriptions = candidates.filter(s => s.plan?.type !== PlanType.FREE);

    if (subscriptions.length === 0) {
      return;
    }

    this.logger.log(`Renewal cycle: processing ${subscriptions.length} subscription(s)`);

    let succeeded = 0;
    let failed = 0;

    for (const subscription of subscriptions) {
      // Apply a pending downgrade before renewing, if the effective date has arrived
      if (subscription.metadata?.pendingPlanChange) {
        await this.applyPendingPlanChange(subscription, now);
        // Reload so renewSubscription() sees the updated planId
        const refreshed = await this.subscriptionRepository.findOne({
          where: { id: subscription.id },
          relations: ['plan'],
        });
        if (refreshed) Object.assign(subscription, refreshed);
      }

      try {
        await this.subscriptionService.renewSubscription(subscription.id);
        succeeded++;
      } catch (error) {
        failed++;
        this.logger.error(
          `Failed to renew subscription ${subscription.id} (user: ${subscription.userId}): ` +
            `${error instanceof Error ? error.message : 'Unknown error'}`,
        );
        // Mark PAST_DUE → retried next hour automatically (still matches renewal query)
        try {
          await this.subscriptionRepository.update(subscription.id, {
            status: SubscriptionStatus.PAST_DUE,
          });
        } catch (updateError) {
          this.logger.error(
            `Failed to mark subscription ${subscription.id} as PAST_DUE: ` +
              `${updateError instanceof Error ? updateError.message : 'Unknown error'}`,
          );
        }
      }
    }

    this.logger.log(`Renewal cycle complete: ${succeeded} succeeded, ${failed} failed`);
  }

  /**
   * Apply a pending plan change that was scheduled to take effect at period end.
   * Clears the pendingPlanChange from metadata after applying.
   */
  private async applyPendingPlanChange(subscription: Subscription, now: Date): Promise<void> {
    const pending = subscription.metadata?.pendingPlanChange;
    if (!pending) return;

    const effectiveDate = new Date(pending.effectiveDate);
    if (effectiveDate > now) return;

    const newPlan = await this.planRepository.findOne({
      where: { type: pending.newPlanType as PlanType, isActive: true },
    });

    if (!newPlan) {
      this.logger.warn(
        `Pending plan change for subscription ${subscription.id}: plan type ` +
          `'${pending.newPlanType}' not found — skipping`,
      );
      return;
    }

    // Remove pendingPlanChange from metadata
    const { pendingPlanChange: _removed, ...remainingMeta } = subscription.metadata!;
    const updatedMeta = Object.keys(remainingMeta).length > 0 ? remainingMeta : null;

    await this.subscriptionRepository.update(subscription.id, {
      planId: newPlan.id,
      metadata: updatedMeta,
    });

    this.logger.log(
      `Applied pending plan change for subscription ${subscription.id}: ` +
        `${subscription.plan?.type} → ${newPlan.type}`,
    );
  }
}
