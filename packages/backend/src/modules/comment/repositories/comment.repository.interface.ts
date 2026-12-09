import { Comment } from '../../../entities/comment.entity';
import { IBaseRepository } from '../../../common/database';

export interface CommentFilterOptions {
  targetType?: string;
  targetId?: string;
  status?: string;
  includeResolved?: boolean;
  skip: number;
  limit: number;
}

export interface ICommentRepository extends IBaseRepository<Comment> {
  /**
   * Load top-level comments (parentId IS NULL) with all relations,
   * filtered by optional targetType/targetId/status conditions.
   * Returns [items, total] for pagination.
   */
  findTopLevelWithFilters(canvasId: string, options: CommentFilterOptions): Promise<[Comment[], number]>;

  /**
   * Atomic resolve/unresolve using a single UPDATE WHERE to prevent
   * duplicate-resolution race conditions (#277).
   */
  atomicResolve(id: string, userId: string, resolved: boolean): Promise<void>;
}
