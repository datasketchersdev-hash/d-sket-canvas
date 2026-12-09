import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { CreditTransaction } from '../../../entities/credit-transaction.entity';
import { TypeOrmBaseRepository } from '../../../common/database';
import { IPaymentCreditTransactionRepository } from './payment-credit-transaction.repository.interface';

@Injectable()
export class TypeOrmPaymentCreditTransactionRepository
  extends TypeOrmBaseRepository<CreditTransaction>
  implements IPaymentCreditTransactionRepository
{
  constructor(
    @InjectRepository(CreditTransaction)
    repo: Repository<CreditTransaction>,
  ) {
    super(repo);
  }
}
