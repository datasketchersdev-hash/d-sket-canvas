import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Canvas } from '../../../entities/canvas.entity';
import { TypeOrmBaseRepository } from '../../../common/database';
import { IExportCanvasRepository } from './export-canvas.repository.interface';

@Injectable()
export class TypeOrmExportCanvasRepository
  extends TypeOrmBaseRepository<Canvas>
  implements IExportCanvasRepository
{
  constructor(
    @InjectRepository(Canvas)
    repo: Repository<Canvas>,
  ) {
    super(repo);
  }
}
