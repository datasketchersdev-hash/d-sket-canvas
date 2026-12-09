import { Subscription } from '../../../entities/subscription.entity';
import { IBaseRepository } from '../../../common/database';

export interface IAiSubscriptionRepository extends IBaseRepository<Subscription> {}
