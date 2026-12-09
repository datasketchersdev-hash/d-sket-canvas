import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { WorkspaceMember } from '../../../entities/workspace-member.entity';
import { TypeOrmBaseRepository } from '../../../common/database';
import { IPermissionWorkspaceMemberRepository } from './permission-workspace-member.repository.interface';

@Injectable()
export class TypeOrmPermissionWorkspaceMemberRepository
  extends TypeOrmBaseRepository<WorkspaceMember>
  implements IPermissionWorkspaceMemberRepository
{
  constructor(
    @InjectRepository(WorkspaceMember)
    repo: Repository<WorkspaceMember>,
  ) {
    super(repo);
  }
}
