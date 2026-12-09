import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { WorkspaceMember } from '../../../entities/workspace-member.entity';
import { TypeOrmBaseRepository } from '../../../common/database';
import { IInvitationWorkspaceMemberRepository } from './invitation-workspace-member.repository.interface';

@Injectable()
export class TypeOrmInvitationWorkspaceMemberRepository
  extends TypeOrmBaseRepository<WorkspaceMember>
  implements IInvitationWorkspaceMemberRepository
{
  constructor(
    @InjectRepository(WorkspaceMember)
    repo: Repository<WorkspaceMember>,
  ) {
    super(repo);
  }
}
