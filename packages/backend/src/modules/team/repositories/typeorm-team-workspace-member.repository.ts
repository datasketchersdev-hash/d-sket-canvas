import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { WorkspaceMember } from '../../../entities/workspace-member.entity';
import { TypeOrmBaseRepository } from '../../../common/database';
import { ITeamWorkspaceMemberRepository } from './team-workspace-member.repository.interface';

@Injectable()
export class TypeOrmTeamWorkspaceMemberRepository
  extends TypeOrmBaseRepository<WorkspaceMember>
  implements ITeamWorkspaceMemberRepository
{
  constructor(
    @InjectRepository(WorkspaceMember)
    repo: Repository<WorkspaceMember>,
  ) {
    super(repo);
  }
}
