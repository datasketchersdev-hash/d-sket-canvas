import { CanvasHistory } from '../../../entities/canvas-history.entity';
import { IBaseRepository } from '../../../common/database';

export interface HistoryListOptions {
  canvasId: string;
  filterUserId?: string | undefined;
  startDate?: string | undefined;
  endDate?: string | undefined;
  skip: number;
  limit: number;
}

export interface ICanvasHistoryRepository extends IBaseRepository<CanvasHistory> {
  /**
   * Paginated history list with changedByUser relation, filtered by various criteria.
   */
  findHistoryList(options: HistoryListOptions): Promise<[CanvasHistory[], number]>;

  /**
   * Fetch all history entries older than cutoffDate for a canvas (for compression).
   */
  findOldEntriesBefore(canvasId: string, cutoffDate: Date): Promise<CanvasHistory[]>;
}
