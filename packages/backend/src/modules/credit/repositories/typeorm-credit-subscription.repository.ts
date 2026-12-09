import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Subscription } from '../../../entities/subscription.entity';
import { TypeOrmBaseRepository } from '../../../common/database';
import { ICreditSubscriptionRepository } from './credit-subscription.repository.interface';

@Injectable()
export class TypeOrmCreditSubscriptionRepository
  extends TypeOrmBaseRepository<Subscription>
  implements ICreditSubscriptionRepository
{
  constructor(
    @InjectRepository(Subscription)
    repo: Repository<Subscription>,
  ) {
    super(repo);
  }
}
