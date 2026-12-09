import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { User } from '../../../entities/user.entity';
import { TypeOrmBaseRepository } from '../../../common/database';
import { ITeamUserRepository } from './team-user.repository.interface';

@Injectable()
export class TypeOrmTeamUserRepository
  extends TypeOrmBaseRepository<User>
  implements ITeamUserRepository
{
  constructor(
    @InjectRepository(User)
    repo: Repository<User>,
  ) {
    super(repo);
  }
}
