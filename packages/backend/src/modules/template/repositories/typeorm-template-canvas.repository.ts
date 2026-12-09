import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Canvas } from '../../../entities/canvas.entity';
import { TypeOrmBaseRepository } from '../../../common/database';
import { ITemplateCanvasRepository } from './template-canvas.repository.interface';

@Injectable()
export class TypeOrmTemplateCanvasRepository
  extends TypeOrmBaseRepository<Canvas>
  implements ITemplateCanvasRepository
{
  constructor(
    @InjectRepository(Canvas)
    repo: Repository<Canvas>,
  ) {
    super(repo);
  }
}
