import { Injectable, Logger } from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import { SubscriptionService } from './subscription.service';
import { CreditService } from '../credit/credit.service';
import { TransactionType } from '../credit/dto';
import { RedisConfigService } from '../../common/config/redis.config';
import { runWithDistributedCronLock } from './distributed-cron-lock';

/**
 * Subscription Scheduler
 *
 * Handles periodic subscription tasks:
 * 1. Daily: process expired trials → downgrade to Free
 * 2. Daily: process expired subscriptions → downgrade to Free
 * 3. Monthly (1st): grant monthly credits to all active subscriptions
 */
@Injectable()
export class SubscriptionScheduler {
  private readonly logger = new Logger(SubscriptionScheduler.name);

  constructor(
    private readonly subscriptionService: SubscriptionService,
    private readonly creditService: CreditService,
    private readonly redisConfigService: RedisConfigService,
  ) {}

  /**
   * Daily at 00:05 UTC — process expired trials and subscriptions
   */
  @Cron('0 5 0 * * *')
  async handleExpiredSubscriptions(): Promise<void> {
    await runWithDistributedCronLock(
      {
        redisConfigService: this.redisConfigService,
        logger: this.logger,
        key: 'subscription:cron:expired-subscriptions',
        ttlSeconds: 3600,
        jobName: 'Daily expired subscription job',
      },
      () => this.processExpiredSubscriptionsOnce(),
    );
  }

  private async processExpiredSubscriptionsOnce(): Promise<void> {
    this.logger.log('Running daily expired subscription check...');

    try {
      const trialCount = await this.subscriptionService.processExpiredTrials();
      const expiredCount = await this.subscriptionService.processExpiredSubscriptions();

      this.logger.log(
        `Expired subscription check complete: ${trialCount} trials expired, ${expiredCount} subscriptions expired`,
      );
    } catch (error) {
      this.logger.error(
        `Failed to process expired subscriptions: ${error instanceof Error ? error.message : 'Unknown error'}`,
      );
    }
  }

  /**
   * Monthly on 1st at 00:30 UTC — grant monthly credits to active subscriptions
   * Uses credit transaction dedup: checks last SUBSCRIPTION grant in current month
   */
  @Cron('0 30 0 1 * *')
  async handleMonthlyCreditGrant(): Promise<void> {
    await runWithDistributedCronLock(
      {
        redisConfigService: this.redisConfigService,
        logger: this.logger,
        key: 'subscription:cron:monthly-credit-grant',
        ttlSeconds: 7200,
        jobName: 'Monthly credit grant job',
      },
      () => this.processMonthlyCreditGrantOnce(),
    );
  }

  private async processMonthlyCreditGrantOnce(): Promise<void> {
    this.logger.log('Running monthly credit grant...');

    try {
      const subscriptions = await this.subscriptionService.getActiveSubscriptionsForCreditGrant();

      let granted = 0;
      let skipped = 0;

      // 순차 await 제거 → Promise.allSettled 병렬화 (N개 구독 처리 시간 단축)
      const monthStart = new Date();
      monthStart.setDate(1);
      monthStart.setHours(0, 0, 0, 0);

      const results = await Promise.allSettled(
        subscriptions.map(async sub => {
          // Dedup: check if credits were already granted this month
          const existingGrant = await this.creditService.getTransactions(sub.userId, {
            type: TransactionType.SUBSCRIPTION,
            startDate: monthStart.toISOString(),
            limit: 1,
          });

          if (existingGrant.total > 0) {
            return 'skipped' as const;
          }

          await this.creditService.addCredits(
            sub.userId,
            sub.monthlyCredits,
            `Monthly credit grant: ${sub.planType} plan`,
            TransactionType.SUBSCRIPTION,
            {
              subscriptionId: sub.subscriptionId,
              planType: sub.planType,
              source: 'monthly_scheduler',
            },
          );

          return 'granted' as const;
        }),
      );

      for (let i = 0; i < results.length; i++) {
        const result = results[i];
        const subscription = subscriptions[i];
        if (!result || !subscription) continue;
        if (result.status === 'fulfilled') {
          if (result.value === 'granted') granted++;
          else skipped++;
        } else {
          this.logger.error(
            `Failed to grant credits for user ${subscription.userId}: ${result.reason instanceof Error ? result.reason.message : 'Unknown error'}`,
          );
        }
      }

      this.logger.log(
        `Monthly credit grant complete: ${granted} granted, ${skipped} skipped (already granted)`,
      );
    } catch (error) {
      this.logger.error(
        `Failed to run monthly credit grant: ${error instanceof Error ? error.message : 'Unknown error'}`,
      );
    }
  }
}
