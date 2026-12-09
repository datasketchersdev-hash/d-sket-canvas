import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Canvas } from '../../../entities/canvas.entity';
import { TypeOrmBaseRepository } from '../../../common/database';
import { IPermissionCanvasRepository } from './permission-canvas.repository.interface';

@Injectable()
export class TypeOrmPermissionCanvasRepository
  extends TypeOrmBaseRepository<Canvas>
  implements IPermissionCanvasRepository
{
  constructor(
    @InjectRepository(Canvas)
    repo: Repository<Canvas>,
  ) {
    super(repo);
  }
}
