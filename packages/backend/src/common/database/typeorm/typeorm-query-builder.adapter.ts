import { ObjectLiteral, SelectQueryBuilder } from 'typeorm';
import { IQueryBuilder } from '../interfaces/query-builder.interface';

/**
 * Adapter that wraps TypeORM's SelectQueryBuilder behind the IQueryBuilder<T> interface.
 *
 * Created by TypeOrmBaseRepository.createQueryBuilder() or factory helpers.
 * Never imported directly in service code.
 */
export class TypeOrmQueryBuilderAdapter<T extends ObjectLiteral>
  implements IQueryBuilder<T>
{
  constructor(private readonly qb: SelectQueryBuilder<T>) {}

  where(condition: string, params?: Record<string, unknown>): IQueryBuilder<T> {
    this.qb.where(condition, params);
    return this;
  }

  andWhere(condition: string, params?: Record<string, unknown>): IQueryBuilder<T> {
    this.qb.andWhere(condition, params);
    return this;
  }

  orWhere(condition: string, params?: Record<string, unknown>): IQueryBuilder<T> {
    this.qb.orWhere(condition, params);
    return this;
  }

  join(relation: string, alias: string): IQueryBuilder<T> {
    this.qb.innerJoinAndSelect(relation, alias);
    return this;
  }

  leftJoin(relation: string, alias: string): IQueryBuilder<T> {
    this.qb.leftJoinAndSelect(relation, alias);
    return this;
  }

  innerJoin(relation: string, alias: string): IQueryBuilder<T> {
    this.qb.innerJoinAndSelect(relation, alias);
    return this;
  }

  select(fields: string[]): IQueryBuilder<T> {
    this.qb.select(fields);
    return this;
  }

  addSelect(field: string, alias?: string): IQueryBuilder<T> {
    this.qb.addSelect(field, alias);
    return this;
  }

  orderBy(field: string, direction: 'ASC' | 'DESC'): IQueryBuilder<T> {
    this.qb.orderBy(field, direction);
    return this;
  }

  addOrderBy(field: string, direction: 'ASC' | 'DESC'): IQueryBuilder<T> {
    this.qb.addOrderBy(field, direction);
    return this;
  }

  skip(count: number): IQueryBuilder<T> {
    this.qb.skip(count);
    return this;
  }

  take(count: number): IQueryBuilder<T> {
    this.qb.take(count);
    return this;
  }

  getOne(): Promise<T | null> {
    return this.qb.getOne();
  }

  getMany(): Promise<T[]> {
    return this.qb.getMany();
  }

  getCount(): Promise<number> {
    return this.qb.getCount();
  }

  getManyAndCount(): Promise<[T[], number]> {
    return this.qb.getManyAndCount();
  }

  getRawMany<R = Record<string, unknown>>(): Promise<R[]> {
    return this.qb.getRawMany<R>();
  }

  async getRawOne<R = Record<string, unknown>>(): Promise<R | null> {
    const result = await this.qb.getRawOne<R>();
    return result ?? null;
  }

  /**
   * Escape hatch: access the underlying TypeORM QueryBuilder when the
   * IQueryBuilder interface is insufficient (e.g. subQueries, raw expressions).
   * Use sparingly — complex queries should be encapsulated as named Repository methods.
   */
  unwrap(): SelectQueryBuilder<T> {
    return this.qb;
  }
}
