import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { SubscriptionPlan } from '../../../entities/subscription-plan.entity';
import { TypeOrmBaseRepository } from '../../../common/database';
import { ISubscriptionPlanRepository } from './subscription-plan.repository.interface';

@Injectable()
export class TypeOrmSubscriptionPlanRepository
  extends TypeOrmBaseRepository<SubscriptionPlan>
  implements ISubscriptionPlanRepository
{
  constructor(
    @InjectRepository(SubscriptionPlan)
    repo: Repository<SubscriptionPlan>,
  ) {
    super(repo);
  }
}
