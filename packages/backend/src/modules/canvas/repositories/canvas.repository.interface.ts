import { Canvas, CanvasStatus } from '../../../entities/canvas.entity';
import { IBaseRepository } from '../../../common/database';

export interface CanvasListOptions {
  userId: string;
  status?: CanvasStatus | undefined;
  search?: string | undefined;
  folderId?: string | null | 'null' | undefined;
  isPublic?: boolean | undefined;
  sortBy?: string | undefined;
  sortOrder?: 'ASC' | 'DESC' | undefined;
  skip: number;
  limit: number;
}

export interface CanvasListResult {
  entities: Canvas[];
  raw: Record<string, string>[];
  total: number;
}

export interface ICanvasRepository extends IBaseRepository<Canvas> {
  /** Load a canvas and its owner/folder in one query for the detail response. */
  findDetailById(id: string): Promise<Canvas | null>;

  /**
   * Complex list query: selective columns + SQL-computed node/edge counts.
   * Returns both TypeORM entities and raw rows (for computed columns).
   */
  findListWithCounts(options: CanvasListOptions): Promise<CanvasListResult>;

  /**
   * Atomic optimistic locking update: UPDATE ... WHERE id = :id AND version = :expected.
   * Returns number of affected rows (0 = version conflict).
   */
  atomicOptimisticUpdate(
    id: string,
    data: Record<string, unknown>,
    expectedVersion: number,
  ): Promise<number>;
}
