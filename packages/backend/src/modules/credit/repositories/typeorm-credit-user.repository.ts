import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { User } from '../../../entities/user.entity';
import { TypeOrmBaseRepository } from '../../../common/database';
import { ICreditUserRepository } from './credit-user.repository.interface';

@Injectable()
export class TypeOrmCreditUserRepository
  extends TypeOrmBaseRepository<User>
  implements ICreditUserRepository
{
  constructor(
    @InjectRepository(User)
    repo: Repository<User>,
  ) {
    super(repo);
  }
}
