import { Injectable } from '@nestjs/common';
import { Repository } from 'typeorm';
import { Canvas } from '../../../entities/canvas.entity';
import { TypeOrmBaseRepository } from '../../../common/database';
import { IWorkspaceCanvasRepository } from './workspace-canvas.repository.interface';

@Injectable()
export class TypeOrmWorkspaceCanvasRepository
  extends TypeOrmBaseRepository<Canvas>
  implements IWorkspaceCanvasRepository
{
  constructor(repo: Repository<Canvas>) {
    super(repo);
  }

  async countByWorkspace(workspaceId: string): Promise<number> {
    return this.repo
      .createQueryBuilder('canvas')
      .leftJoin('canvas.folder', 'folder')
      .where('folder.workspaceId = :workspaceId', { workspaceId })
      .andWhere('canvas.status = :status', { status: 'active' })
      .getCount();
  }

  async findCanvasCountsByWorkspaces(
    workspaceIds: string[],
  ): Promise<{ workspaceId: string; count: string }[]> {
    return this.repo
      .createQueryBuilder('canvas')
      .leftJoin('canvas.folder', 'folder')
      .select('folder.workspaceId', 'workspaceId')
      .addSelect('COUNT(canvas.id)', 'count')
      .where('folder.workspaceId IN (:...workspaceIds)', { workspaceIds })
      .andWhere('canvas.status = :status', { status: 'active' })
      .groupBy('folder.workspaceId')
      .getRawMany<{ workspaceId: string; count: string }>();
  }
}
