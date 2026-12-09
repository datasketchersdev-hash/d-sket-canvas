import { Injectable, Inject } from '@nestjs/common';
import { Subscription } from '../../entities/subscription.entity';
import { SUBSCRIPTION_REPOSITORY, ISubscriptionRepository } from './repositories';

/**
 * PlanCheckService
 *
 * Single source of truth for resolving a user's active subscription plan type.
 * Used by AiUsageCapGuard and ProPlanGuard to eliminate duplicated queries.
 *
 * Returns 'free' when the user has no active subscription.
 */
@Injectable()
export class PlanCheckService {
  constructor(
    @Inject(SUBSCRIPTION_REPOSITORY)
    private readonly subscriptionRepository: ISubscriptionRepository,
  ) {}

  /**
   * Returns the plan type string for the user's active subscription.
   * Falls back to 'free' when no active subscription exists.
   */
  async getPlanType(userId: string): Promise<string> {
    // Include TRIALING — a Pro free trial grants Pro features. Without this,
    // trialing users are misclassified as 'free' and hit the free AI cap.
    const sub = await this.subscriptionRepository.findActiveWithPlan(userId);

    return sub?.plan?.type ?? 'free';
  }
}
