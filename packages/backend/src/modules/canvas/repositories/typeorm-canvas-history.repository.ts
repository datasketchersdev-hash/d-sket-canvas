import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { CanvasHistory } from '../../../entities/canvas-history.entity';
import { TypeOrmBaseRepository } from '../../../common/database';
import {
  ICanvasHistoryRepository,
  HistoryListOptions,
} from './canvas-history.repository.interface';

@Injectable()
export class TypeOrmCanvasHistoryRepository
  extends TypeOrmBaseRepository<CanvasHistory>
  implements ICanvasHistoryRepository
{
  constructor(
    @InjectRepository(CanvasHistory)
    repo: Repository<CanvasHistory>,
  ) {
    super(repo);
  }

  async findHistoryList(options: HistoryListOptions): Promise<[CanvasHistory[], number]> {
    const { canvasId, filterUserId, startDate, endDate, skip, limit } = options;

    const qb = this.repo
      .createQueryBuilder('history')
      .leftJoinAndSelect('history.changedByUser', 'user')
      .where('history.canvasId = :canvasId', { canvasId })
      .orderBy('history.version', 'DESC')
      .skip(skip)
      .take(limit);

    if (filterUserId) {
      qb.andWhere('history.changedBy = :filterUserId', { filterUserId });
    }

    if (startDate) {
      qb.andWhere('history.createdAt >= :startDate', { startDate: new Date(startDate) });
    }

    if (endDate) {
      qb.andWhere('history.createdAt <= :endDate', { endDate: new Date(endDate) });
    }

    return qb.getManyAndCount();
  }

  async findOldEntriesBefore(canvasId: string, cutoffDate: Date): Promise<CanvasHistory[]> {
    return this.repo
      .createQueryBuilder('history')
      .where('history.canvasId = :canvasId', { canvasId })
      .andWhere('history.createdAt < :cutoffDate', { cutoffDate })
      .orderBy('history.version', 'ASC')
      .getMany();
  }
}
