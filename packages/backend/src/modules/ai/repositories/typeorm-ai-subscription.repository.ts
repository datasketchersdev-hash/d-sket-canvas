import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Subscription } from '../../../entities/subscription.entity';
import { TypeOrmBaseRepository } from '../../../common/database';
import { IAiSubscriptionRepository } from './ai-subscription.repository.interface';

@Injectable()
export class TypeOrmAiSubscriptionRepository
  extends TypeOrmBaseRepository<Subscription>
  implements IAiSubscriptionRepository
{
  constructor(
    @InjectRepository(Subscription)
    repo: Repository<Subscription>,
  ) {
    super(repo);
  }
}
