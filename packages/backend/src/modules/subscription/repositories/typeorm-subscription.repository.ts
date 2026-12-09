import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { DeepPartial, Repository } from 'typeorm';
import {
  Subscription,
  SubscriptionStatus,
} from '../../../entities/subscription.entity';
import { TypeOrmBaseRepository } from '../../../common/database';
import { ISubscriptionRepository } from './subscription.repository.interface';

@Injectable()
export class TypeOrmSubscriptionRepository
  extends TypeOrmBaseRepository<Subscription>
  implements ISubscriptionRepository
{
  constructor(
    @InjectRepository(Subscription)
    repo: Repository<Subscription>,
  ) {
    super(repo);
  }

  save(entity: Subscription): Promise<Subscription> {
    return this.repo.save(entity);
  }

  createEntity(data: DeepPartial<Subscription>): Subscription {
    return this.repo.create(data);
  }

  async findExpiredOrExpiring(params: {
    canceledStatuses: string[];
    cancelAtCutoff: Date;
    activeStatuses: string[];
    currentPeriodEndCutoff: Date;
    pastDueGraceCutoff: Date;
  }): Promise<Subscription[]> {
    const { cancelAtCutoff, currentPeriodEndCutoff, pastDueGraceCutoff } = params;

    return this.repo.find({
      where: [
        {
          status: SubscriptionStatus.CANCELED,
          cancelAt: cancelAtCutoff as never,
        },
        {
          status: SubscriptionStatus.ACTIVE,
          currentPeriodEnd: currentPeriodEndCutoff as never,
          autoRenew: false,
        },
        {
          status: SubscriptionStatus.PAST_DUE,
          currentPeriodEnd: currentPeriodEndCutoff as never,
          autoRenew: false,
        },
        {
          status: SubscriptionStatus.PAST_DUE,
          currentPeriodEnd: pastDueGraceCutoff as never,
          autoRenew: true,
        },
        {
          status: SubscriptionStatus.TRIALING,
          trialEnd: currentPeriodEndCutoff as never,
        },
      ],
    });
  }

  async findExpiredTrials(now: Date): Promise<Subscription[]> {
    return this.repo
      .createQueryBuilder('s')
      .leftJoinAndSelect('s.plan', 'plan')
      .where('s.status = :status', { status: SubscriptionStatus.TRIALING })
      .andWhere('s.trialEnd <= :now', { now })
      .getMany();
  }

  async findByBillingKey(billingKey: string): Promise<Subscription | null> {
    return this.repo
      .createQueryBuilder('sub')
      .leftJoinAndSelect('sub.plan', 'plan')
      .where("sub.metadata->>'billingKey' = :billingKey", { billingKey })
      .andWhere('sub.status IN (:...statuses)', {
        statuses: [SubscriptionStatus.ACTIVE, SubscriptionStatus.PAST_DUE],
      })
      .getOne();
  }

  async findActiveWithPlan(userId: string): Promise<Subscription | null> {
    return this.repo
      .createQueryBuilder('sub')
      .leftJoinAndSelect('sub.plan', 'plan')
      .where('sub.userId = :userId', { userId })
      .andWhere('sub.status IN (:...statuses)', {
        statuses: [SubscriptionStatus.ACTIVE, SubscriptionStatus.TRIALING],
      })
      .orderBy("CASE WHEN plan.type = 'free' THEN 1 ELSE 0 END", 'ASC')
      .addOrderBy('sub.createdAt', 'DESC')
      .getOne();
  }
}
