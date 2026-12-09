import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Workspace } from '../../../entities/workspace.entity';
import { TypeOrmBaseRepository } from '../../../common/database';
import { ITeamWorkspaceRepository } from './team-workspace.repository.interface';

@Injectable()
export class TypeOrmTeamWorkspaceRepository
  extends TypeOrmBaseRepository<Workspace>
  implements ITeamWorkspaceRepository
{
  constructor(
    @InjectRepository(Workspace)
    repo: Repository<Workspace>,
  ) {
    super(repo);
  }
}
