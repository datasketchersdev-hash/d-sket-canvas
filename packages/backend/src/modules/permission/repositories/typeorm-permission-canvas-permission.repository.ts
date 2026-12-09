import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { CanvasPermission } from '../../../entities/canvas-permission.entity';
import { TypeOrmBaseRepository } from '../../../common/database';
import { IPermissionCanvasPermissionRepository } from './permission-canvas-permission.repository.interface';

@Injectable()
export class TypeOrmPermissionCanvasPermissionRepository
  extends TypeOrmBaseRepository<CanvasPermission>
  implements IPermissionCanvasPermissionRepository
{
  constructor(
    @InjectRepository(CanvasPermission)
    repo: Repository<CanvasPermission>,
  ) {
    super(repo);
  }
}
