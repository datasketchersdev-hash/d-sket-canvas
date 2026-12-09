import { Subscription } from '../../../entities/subscription.entity';
import { IBaseRepository } from '../../../common/database';
import { DeepPartial } from 'typeorm';

export interface ISubscriptionRepository extends IBaseRepository<Subscription> {
  /**
   * Persist an entity that was retrieved (with relations) via DataSource/manager.
   * Needed to avoid save()-on-null-FK issues — prefer update() for plain property
   * changes, but for already-loaded entities with relation objects, save is required.
   */
  save(entity: Subscription): Promise<Subscription>;

  /**
   * Create a new entity instance in-memory (without persisting).
   * Used when the entity needs to be further modified before save.
   */
  createEntity(data: DeepPartial<Subscription>): Subscription;

  /**
   * Find subscriptions expiring soon with related plan (for processExpiredSubscriptions).
   */
  findExpiredOrExpiring(params: {
    canceledStatuses: string[];
    cancelAtCutoff: Date;
    activeStatuses: string[];
    currentPeriodEndCutoff: Date;
    pastDueGraceCutoff: Date;
  }): Promise<Subscription[]>;

  /**
   * Find expired trials (for processExpiredTrials).
   */
  findExpiredTrials(now: Date): Promise<Subscription[]>;

  /**
   * Find subscription by TossPayments billingKey.
   */
  findByBillingKey(billingKey: string): Promise<Subscription | null>;

  /**
   * Find the most-recent active/trialing subscription with its plan loaded.
   * Returns null when no active subscription exists.
   * Used by PlanLimitService and PlanCheckService.
   */
  findActiveWithPlan(userId: string): Promise<Subscription | null>;
}
