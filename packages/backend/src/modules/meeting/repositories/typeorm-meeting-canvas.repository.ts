import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Canvas } from '../../../entities/canvas.entity';
import { TypeOrmBaseRepository } from '../../../common/database';
import { IMeetingCanvasRepository } from './meeting-canvas.repository.interface';

@Injectable()
export class TypeOrmMeetingCanvasRepository
  extends TypeOrmBaseRepository<Canvas>
  implements IMeetingCanvasRepository
{
  constructor(
    @InjectRepository(Canvas)
    repo: Repository<Canvas>,
  ) {
    super(repo);
  }

  async findCanvasNodes(canvasId: string): Promise<Pick<Canvas, 'id' | 'nodes' | 'edges'> | null> {
    const result = await this.repo.findOne({
      where: { id: canvasId },
      select: { id: true, nodes: true, edges: true },
    });
    return result ?? null;
  }
}
