import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Comment, CommentStatus } from '../../../entities/comment.entity';
import { TypeOrmBaseRepository } from '../../../common/database';
import { ICommentRepository, CommentFilterOptions } from './comment.repository.interface';

@Injectable()
export class TypeOrmCommentRepository
  extends TypeOrmBaseRepository<Comment>
  implements ICommentRepository
{
  constructor(
    @InjectRepository(Comment)
    repo: Repository<Comment>,
  ) {
    super(repo);
  }

  async findTopLevelWithFilters(
    canvasId: string,
    options: CommentFilterOptions,
  ): Promise<[Comment[], number]> {
    const qb = this.repo
      .createQueryBuilder('comment')
      .leftJoinAndSelect('comment.author', 'author')
      .leftJoinAndSelect('comment.resolvedBy', 'resolvedBy')
      .leftJoinAndSelect('comment.reactions', 'reactions')
      .leftJoinAndSelect('reactions.user', 'reactionUser')
      .leftJoinAndSelect('comment.mentions', 'mentions')
      .where('comment.canvasId = :canvasId', { canvasId })
      .andWhere('comment.deletedAt IS NULL')
      .andWhere('comment.parentId IS NULL');

    if (options.targetType) {
      qb.andWhere('comment.targetType = :targetType', { targetType: options.targetType });
    }
    if (options.targetId) {
      qb.andWhere('comment.targetId = :targetId', { targetId: options.targetId });
    }
    if (options.status) {
      qb.andWhere('comment.status = :status', { status: options.status });
    } else if (options.includeResolved === false) {
      qb.andWhere('comment.status != :resolvedStatus', {
        resolvedStatus: CommentStatus.RESOLVED,
      });
    }

    qb.orderBy('comment.createdAt', 'DESC').skip(options.skip).take(options.limit);

    return qb.getManyAndCount();
  }

  async atomicResolve(id: string, userId: string, resolved: boolean): Promise<void> {
    if (resolved) {
      await this.repo
        .createQueryBuilder()
        .update(Comment)
        .set({ status: CommentStatus.RESOLVED, resolvedById: userId, resolvedAt: new Date() })
        .where('id = :id AND status != :status AND "deletedAt" IS NULL', {
          id,
          status: CommentStatus.RESOLVED,
        })
        .execute();
    } else {
      await this.repo
        .createQueryBuilder()
        .update(Comment)
        .set({
          status: CommentStatus.ACTIVE,
          resolvedById: null as unknown as string,
          resolvedAt: null as unknown as Date,
        })
        .where('id = :id AND status = :status AND "deletedAt" IS NULL', {
          id,
          status: CommentStatus.RESOLVED,
        })
        .execute();
    }
  }
}
