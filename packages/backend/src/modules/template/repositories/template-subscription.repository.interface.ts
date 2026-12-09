import { Subscription } from '../../../entities/subscription.entity';
import { IBaseRepository } from '../../../common/database';

export interface ITemplateSubscriptionRepository extends IBaseRepository<Subscription> {
  findActiveWithPlan(userId: string): Promise<Subscription | null>;
}
