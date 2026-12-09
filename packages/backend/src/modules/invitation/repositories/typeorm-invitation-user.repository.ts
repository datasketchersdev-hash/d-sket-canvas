import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { User } from '../../../entities/user.entity';
import { TypeOrmBaseRepository } from '../../../common/database';
import { IInvitationUserRepository } from './invitation-user.repository.interface';

@Injectable()
export class TypeOrmInvitationUserRepository
  extends TypeOrmBaseRepository<User>
  implements IInvitationUserRepository
{
  constructor(
    @InjectRepository(User)
    repo: Repository<User>,
  ) {
    super(repo);
  }
}
