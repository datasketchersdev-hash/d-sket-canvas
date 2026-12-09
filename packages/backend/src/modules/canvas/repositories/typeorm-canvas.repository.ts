import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Canvas, CanvasStatus } from '../../../entities/canvas.entity';
import { TypeOrmBaseRepository } from '../../../common/database';
import {
  ICanvasRepository,
  CanvasListOptions,
  CanvasListResult,
} from './canvas.repository.interface';

@Injectable()
export class TypeOrmCanvasRepository
  extends TypeOrmBaseRepository<Canvas>
  implements ICanvasRepository
{
  constructor(
    @InjectRepository(Canvas)
    repo: Repository<Canvas>,
  ) {
    super(repo);
  }

  async findDetailById(id: string): Promise<Canvas | null> {
    // Both joins are many-to-one, so the canvas primary key identifies one row.
    // Avoid findOne({ relations }), whose implicit take triggers a separate DISTINCT query.
    return this.repo.createQueryBuilder('canvas')
      .leftJoin('canvas.owner', 'owner')
      .addSelect(['owner.id', 'owner.name', 'owner.avatar'])
      .leftJoin('canvas.folder', 'folder')
      .addSelect(['folder.id', 'folder.name'])
      .where('canvas.id = :id', { id })
      .getOne();
  }

  async findListWithCounts(options: CanvasListOptions): Promise<CanvasListResult> {
    const {
      userId,
      status,
      search,
      folderId,
      isPublic,
      sortBy = 'updatedAt',
      sortOrder = 'DESC',
      skip,
      limit,
    } = options;

    const qb = this.repo
      .createQueryBuilder('canvas')
      .select([
        'canvas.id',
        'canvas.name',
        'canvas.description',
        'canvas.status',
        'canvas.isPublic',
        'canvas.thumbnailUrl',
        'canvas.ownerId',
        'canvas.folderId',
        'canvas.createdAt',
        'canvas.updatedAt',
      ])
      .addSelect(`jsonb_array_length(COALESCE(canvas.nodes, '[]'::jsonb))`, 'node_count')
      .addSelect(`jsonb_array_length(COALESCE(canvas.edges, '[]'::jsonb))`, 'edge_count')
      .leftJoin('canvas.owner', 'owner')
      .addSelect(['owner.id', 'owner.name', 'owner.avatar'])
      .where('canvas.ownerId = :userId', { userId })
      .andWhere('canvas.status != :deletedStatus', { deletedStatus: CanvasStatus.DELETED });

    if (status) {
      qb.andWhere('canvas.status = :status', { status });
    }

    if (folderId !== undefined) {
      if (folderId === null || folderId === 'null') {
        qb.andWhere('canvas.folderId IS NULL');
      } else {
        qb.andWhere('canvas.folderId = :folderId', { folderId });
      }
    }

    if (isPublic !== undefined) {
      qb.andWhere('canvas.isPublic = :isPublic', { isPublic });
    }

    if (search) {
      qb.andWhere('(canvas.name ILIKE :search OR canvas.description ILIKE :search)', {
        search: `%${search}%`,
      });
    }

    qb.orderBy(`canvas.${sortBy}`, sortOrder);

    const total = await qb.clone().getCount();
    const { entities, raw } = await qb
      .skip(skip)
      .take(limit)
      .getRawAndEntities();

    return { entities, raw: raw as Record<string, string>[], total };
  }

  async atomicOptimisticUpdate(
    id: string,
    data: Record<string, unknown>,
    expectedVersion: number,
  ): Promise<number> {
    const result = await this.repo
      .createQueryBuilder()
      .update(Canvas)
      .set(data as never)
      .where('id = :id AND version = :expected', { id, expected: expectedVersion })
      .execute();

    return result.affected ?? 0;
  }
}
