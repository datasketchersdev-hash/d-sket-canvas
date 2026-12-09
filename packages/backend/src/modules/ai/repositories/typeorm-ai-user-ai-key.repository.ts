import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { UserAiKey } from '../../../entities/user-ai-key.entity';
import { TypeOrmBaseRepository } from '../../../common/database';
import { IAiUserAiKeyRepository } from './ai-user-ai-key.repository.interface';

@Injectable()
export class TypeOrmAiUserAiKeyRepository
  extends TypeOrmBaseRepository<UserAiKey>
  implements IAiUserAiKeyRepository
{
  constructor(
    @InjectRepository(UserAiKey)
    repo: Repository<UserAiKey>,
  ) {
    super(repo);
  }
}
