import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { User } from '../../../entities/user.entity';
import { TypeOrmBaseRepository } from '../../../common/database';
import { ITemplateUserRepository } from './template-user.repository.interface';

@Injectable()
export class TypeOrmTemplateUserRepository
  extends TypeOrmBaseRepository<User>
  implements ITemplateUserRepository
{
  constructor(
    @InjectRepository(User)
    repo: Repository<User>,
  ) {
    super(repo);
  }
}
