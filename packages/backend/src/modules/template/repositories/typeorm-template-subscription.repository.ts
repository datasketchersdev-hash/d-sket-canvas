import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Subscription, SubscriptionStatus } from '../../../entities/subscription.entity';
import { TypeOrmBaseRepository } from '../../../common/database';
import { ITemplateSubscriptionRepository } from './template-subscription.repository.interface';

@Injectable()
export class TypeOrmTemplateSubscriptionRepository
  extends TypeOrmBaseRepository<Subscription>
  implements ITemplateSubscriptionRepository
{
  constructor(
    @InjectRepository(Subscription)
    repo: Repository<Subscription>,
  ) {
    super(repo);
  }

  async findActiveWithPlan(userId: string): Promise<Subscription | null> {
    return this.repo
      .createQueryBuilder('sub')
      .leftJoinAndSelect('sub.plan', 'plan')
      .where('sub.userId = :userId', { userId })
      .andWhere('sub.status = :status', { status: SubscriptionStatus.ACTIVE })
      .orderBy('sub.createdAt', 'DESC')
      .getOne();
  }
}
