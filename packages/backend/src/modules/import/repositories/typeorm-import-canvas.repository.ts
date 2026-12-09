import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Canvas, CanvasNode, CanvasEdge } from '../../../entities/canvas.entity';
import { TypeOrmBaseRepository } from '../../../common/database';
import { IImportCanvasRepository } from './import-canvas.repository.interface';

@Injectable()
export class TypeOrmImportCanvasRepository
  extends TypeOrmBaseRepository<Canvas>
  implements IImportCanvasRepository
{
  constructor(
    @InjectRepository(Canvas)
    repo: Repository<Canvas>,
  ) {
    super(repo);
  }

  async atomicUpdate(
    id: string,
    nodes: CanvasNode[],
    edges: CanvasEdge[],
    newVersion: number,
    expectedVersion: number,
  ): Promise<number> {
    const result = await this.repo
      .createQueryBuilder()
      .update(Canvas)
      .set({ nodes, edges, version: newVersion })
      .where('id = :id AND version = :expected', { id, expected: expectedVersion })
      .execute();

    return result.affected ?? 0;
  }
}
