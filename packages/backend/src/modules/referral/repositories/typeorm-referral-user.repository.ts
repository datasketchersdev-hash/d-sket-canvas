import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { User } from '../../../entities/user.entity';
import { TypeOrmBaseRepository } from '../../../common/database';
import { IReferralUserRepository } from './referral-user.repository.interface';

@Injectable()
export class TypeOrmReferralUserRepository
  extends TypeOrmBaseRepository<User>
  implements IReferralUserRepository
{
  constructor(
    @InjectRepository(User)
    repo: Repository<User>,
  ) {
    super(repo);
  }
}
