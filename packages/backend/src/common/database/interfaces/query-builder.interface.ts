/**
 * Generic query builder interface.
 *
 * Wraps ORM-specific query builder APIs behind a stable contract.
 * Simple where/join/orderBy/paginate cases can be expressed through this interface.
 * Complex queries (subQuery, addSelect, etc.) should be encapsulated as
 * named Repository methods instead.
 */
export interface IQueryBuilder<T> {
  where(condition: string, params?: Record<string, unknown>): IQueryBuilder<T>;
  andWhere(condition: string, params?: Record<string, unknown>): IQueryBuilder<T>;
  orWhere(condition: string, params?: Record<string, unknown>): IQueryBuilder<T>;

  join(relation: string, alias: string): IQueryBuilder<T>;
  leftJoin(relation: string, alias: string): IQueryBuilder<T>;
  innerJoin(relation: string, alias: string): IQueryBuilder<T>;

  select(fields: string[]): IQueryBuilder<T>;
  addSelect(field: string, alias?: string): IQueryBuilder<T>;

  orderBy(field: string, direction: 'ASC' | 'DESC'): IQueryBuilder<T>;
  addOrderBy(field: string, direction: 'ASC' | 'DESC'): IQueryBuilder<T>;

  skip(count: number): IQueryBuilder<T>;
  take(count: number): IQueryBuilder<T>;

  getOne(): Promise<T | null>;
  getMany(): Promise<T[]>;
  getCount(): Promise<number>;
  getManyAndCount(): Promise<[T[], number]>;
  getRawMany<R = Record<string, unknown>>(): Promise<R[]>;
  getRawOne<R = Record<string, unknown>>(): Promise<R | null>;
}
