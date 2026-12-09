import { DeepPartial, FindOptionsWhere } from 'typeorm';
import { FindOptions, PaginatedResult, PaginationOptions } from './find-options.interface';

/**
 * Base repository interface.
 *
 * Provides a TypeORM-agnostic contract for all CRUD operations.
 * Service layer should depend on this interface, never on TypeORM's Repository<T> directly.
 */
export interface IBaseRepository<T> {
  // ─── Single record ───────────────────────────────────────────────

  findById(id: string): Promise<T | null>;
  findOne(options: FindOptions<T>): Promise<T | null>;
  findOneBy(where: FindOptionsWhere<T>): Promise<T | null>;
  findOneByOrFail(where: FindOptionsWhere<T>): Promise<T>;

  // ─── Multiple records ────────────────────────────────────────────

  findAll(options?: FindOptions<T>): Promise<T[]>;
  findBy(where: FindOptionsWhere<T> | FindOptionsWhere<T>[]): Promise<T[]>;
  findWithPagination(options: PaginationOptions<T>): Promise<PaginatedResult<T>>;

  // ─── Mutations ───────────────────────────────────────────────────

  create(data: DeepPartial<T>): Promise<T>;
  createMany(data: DeepPartial<T>[]): Promise<T[]>;
  update(id: string, data: DeepPartial<T>): Promise<T>;
  delete(id: string): Promise<void>;
  softDelete(id: string): Promise<void>;

  // ─── Utilities ───────────────────────────────────────────────────

  count(where?: FindOptionsWhere<T>): Promise<number>;
  exists(where: FindOptionsWhere<T>): Promise<boolean>;
  findAndCount(options: FindOptions<T>): Promise<[T[], number]>;
  deleteBy(where: FindOptionsWhere<T>): Promise<number>;
}
