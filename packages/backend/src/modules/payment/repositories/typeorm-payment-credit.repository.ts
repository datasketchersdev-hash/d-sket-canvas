import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Credit } from '../../../entities/credit.entity';
import { TypeOrmBaseRepository } from '../../../common/database';
import { IPaymentCreditRepository } from './payment-credit.repository.interface';

@Injectable()
export class TypeOrmPaymentCreditRepository
  extends TypeOrmBaseRepository<Credit>
  implements IPaymentCreditRepository
{
  constructor(
    @InjectRepository(Credit)
    repo: Repository<Credit>,
  ) {
    super(repo);
  }
}
