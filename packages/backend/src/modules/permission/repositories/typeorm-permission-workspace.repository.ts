import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Workspace } from '../../../entities/workspace.entity';
import { TypeOrmBaseRepository } from '../../../common/database';
import { IPermissionWorkspaceRepository } from './permission-workspace.repository.interface';

@Injectable()
export class TypeOrmPermissionWorkspaceRepository
  extends TypeOrmBaseRepository<Workspace>
  implements IPermissionWorkspaceRepository
{
  constructor(
    @InjectRepository(Workspace)
    repo: Repository<Workspace>,
  ) {
    super(repo);
  }
}
