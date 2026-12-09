import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Canvas } from '../../../entities/canvas.entity';
import { TypeOrmBaseRepository } from '../../../common/database';
import { IAiCanvasRepository } from './ai-canvas.repository.interface';

@Injectable()
export class TypeOrmAiCanvasRepository
  extends TypeOrmBaseRepository<Canvas>
  implements IAiCanvasRepository
{
  constructor(
    @InjectRepository(Canvas)
    repo: Repository<Canvas>,
  ) {
    super(repo);
  }
}
