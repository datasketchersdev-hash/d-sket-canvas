import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { User } from '../../../entities/user.entity';
import { TypeOrmBaseRepository } from '../../../common/database';
import { IPaymentUserRepository } from './payment-user.repository.interface';

@Injectable()
export class TypeOrmPaymentUserRepository
  extends TypeOrmBaseRepository<User>
  implements IPaymentUserRepository
{
  constructor(
    @InjectRepository(User)
    repo: Repository<User>,
  ) {
    super(repo);
  }
}
