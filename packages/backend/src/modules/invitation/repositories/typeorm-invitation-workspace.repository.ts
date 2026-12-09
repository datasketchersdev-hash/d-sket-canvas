import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Workspace } from '../../../entities/workspace.entity';
import { TypeOrmBaseRepository } from '../../../common/database';
import { IInvitationWorkspaceRepository } from './invitation-workspace.repository.interface';

@Injectable()
export class TypeOrmInvitationWorkspaceRepository
  extends TypeOrmBaseRepository<Workspace>
  implements IInvitationWorkspaceRepository
{
  constructor(
    @InjectRepository(Workspace)
    repo: Repository<Workspace>,
  ) {
    super(repo);
  }
}
