import { FindOptionsOrder, FindOptionsSelect, FindOptionsWhere } from 'typeorm';

/**
 * Offset-based pagination options
 */
export interface PaginationOptions<T> {
  page: number;
  limit: number;
  where?: FindOptionsWhere<T> | FindOptionsWhere<T>[];
  order?: FindOptionsOrder<T>;
  relations?: string[];
}

/**
 * Paginated result wrapper
 */
export interface PaginatedResult<T> {
  items: T[];
  total: number;
  page: number;
  limit: number;
  totalPages: number;
}

/**
 * Generic find options
 */
export interface FindOptions<T> {
  where?: FindOptionsWhere<T> | FindOptionsWhere<T>[];
  order?: FindOptionsOrder<T>;
  select?: FindOptionsSelect<T>;
  relations?: string[];
  skip?: number;
  take?: number;
  withDeleted?: boolean;
}

/**
 * Transaction isolation levels
 */
export type IsolationLevel =
  | 'READ UNCOMMITTED'
  | 'READ COMMITTED'
  | 'REPEATABLE READ'
  | 'SERIALIZABLE';
