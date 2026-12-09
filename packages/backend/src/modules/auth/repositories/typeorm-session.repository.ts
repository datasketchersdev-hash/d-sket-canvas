import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Session } from '../../../entities/session.entity';
import { TypeOrmBaseRepository } from '../../../common/database';
import { ISessionRepository } from './session.repository.interface';

@Injectable()
export class TypeOrmSessionRepository
  extends TypeOrmBaseRepository<Session>
  implements ISessionRepository
{
  constructor(
    @InjectRepository(Session)
    repo: Repository<Session>,
  ) {
    super(repo);
  }

  async clearRefreshHash(userId: string, hash: string): Promise<void> {
    await this.repo.update({ userId, refreshTokenHash: hash }, { refreshTokenHash: null });
  }
}
