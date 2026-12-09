import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { User } from '../../../entities/user.entity';
import { TypeOrmBaseRepository } from '../../../common/database';
import { IOnboardingUserRepository } from './onboarding-user.repository.interface';

@Injectable()
export class TypeOrmOnboardingUserRepository
  extends TypeOrmBaseRepository<User>
  implements IOnboardingUserRepository
{
  constructor(
    @InjectRepository(User)
    repo: Repository<User>,
  ) {
    super(repo);
  }

  query(sql: string, params?: unknown[]): Promise<unknown> {
    return this.repo.query(sql, params);
  }
}
