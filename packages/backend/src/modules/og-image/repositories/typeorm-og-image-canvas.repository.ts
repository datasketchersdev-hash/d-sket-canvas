import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Canvas } from '../../../entities/canvas.entity';
import { TypeOrmBaseRepository } from '../../../common/database';
import { IOgImageCanvasRepository } from './og-image-canvas.repository.interface';

@Injectable()
export class TypeOrmOgImageCanvasRepository
  extends TypeOrmBaseRepository<Canvas>
  implements IOgImageCanvasRepository
{
  constructor(
    @InjectRepository(Canvas)
    repo: Repository<Canvas>,
  ) {
    super(repo);
  }
}
