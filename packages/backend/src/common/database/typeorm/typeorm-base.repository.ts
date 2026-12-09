import { Injectable, NotFoundException } from '@nestjs/common';
import {
  DeepPartial,
  EntityManager,
  FindOptionsWhere,
  ObjectLiteral,
  Repository,
} from 'typeorm';
import { IBaseRepository } from '../interfaces/base-repository.interface';
import { FindOptions, PaginatedResult, PaginationOptions } from '../interfaces/find-options.interface';

/**
 * Generic TypeORM implementation of IBaseRepository<T>.
 *
 * Subclass this in each module's repository file and inject the
 * TypeORM Repository<T> via the constructor:
 *
 * ```typescript
 * @Injectable()
 * export class TypeOrmCanvasRepository
 *   extends TypeOrmBaseRepository<Canvas>
 *   implements ICanvasRepository
 * {
 *   constructor(
 *     @InjectRepository(Canvas)
 *     repo: Repository<Canvas>,
 *   ) {
 *     super(repo);
 *   }
 * }
 * ```
 *
 * The TypeORM repository is kept private — service code never touches
 * it directly; it only sees IBaseRepository<T>.
 */
@Injectable()
export class TypeOrmBaseRepository<T extends ObjectLiteral> implements IBaseRepository<T> {
  constructor(protected readonly repo: Repository<T>) {}

  // ─── Factories (for use inside transactions) ─────────────────────

  /**
   * Return a new instance of this repository bound to the given EntityManager.
   * Used by TypeOrmTransactionalManager so repository calls inside a
   * transaction share the same QueryRunner connection.
   */
  withManager(manager: EntityManager): this {
    const BoundClass = this.constructor as new (repo: Repository<T>) => this;
    return new BoundClass(manager.getRepository(this.repo.target));
  }

  // ─── Single record ───────────────────────────────────────────────

  async findById(id: string): Promise<T | null> {
    return this.repo.findOne({
      where: { id } as unknown as FindOptionsWhere<T>,
    });
  }

  async findOne(options: FindOptions<T>): Promise<T | null> {
    return this.repo.findOne({
      ...(options.where !== undefined && { where: options.where }),
      ...(options.order !== undefined && { order: options.order }),
      ...(options.select !== undefined && { select: options.select }),
      ...(options.relations !== undefined && { relations: options.relations }),
      ...(options.withDeleted !== undefined && { withDeleted: options.withDeleted }),
    });
  }

  async findOneBy(where: FindOptionsWhere<T>): Promise<T | null> {
    return this.repo.findOne({ where });
  }

  async findOneByOrFail(where: FindOptionsWhere<T>): Promise<T> {
    const entity = await this.repo.findOne({ where });
    if (!entity) {
      throw new NotFoundException(
        `${this.repo.metadata.name} not found`,
      );
    }
    return entity;
  }

  // ─── Multiple records ────────────────────────────────────────────

  async findAll(options?: FindOptions<T>): Promise<T[]> {
    return this.repo.find({
      ...(options?.where !== undefined && { where: options.where }),
      ...(options?.order !== undefined && { order: options.order }),
      ...(options?.select !== undefined && { select: options.select }),
      ...(options?.relations !== undefined && { relations: options.relations }),
      ...(options?.skip !== undefined && { skip: options.skip }),
      ...(options?.take !== undefined && { take: options.take }),
      ...(options?.withDeleted !== undefined && { withDeleted: options.withDeleted }),
    });
  }

  async findBy(where: FindOptionsWhere<T> | FindOptionsWhere<T>[]): Promise<T[]> {
    return this.repo.findBy(where);
  }

  async findWithPagination(options: PaginationOptions<T>): Promise<PaginatedResult<T>> {
    const { page, limit, where, order, relations } = options;
    const skip = (page - 1) * limit;

    const [items, total] = await this.repo.findAndCount({
      ...(where !== undefined && { where }),
      ...(order !== undefined && { order }),
      ...(relations !== undefined && { relations }),
      skip,
      take: limit,
    });

    return {
      items,
      total,
      page,
      limit,
      totalPages: Math.ceil(total / limit),
    };
  }

  async findAndCount(options: FindOptions<T>): Promise<[T[], number]> {
    return this.repo.findAndCount({
      ...(options.where !== undefined && { where: options.where }),
      ...(options.order !== undefined && { order: options.order }),
      ...(options.select !== undefined && { select: options.select }),
      ...(options.relations !== undefined && { relations: options.relations }),
      ...(options.skip !== undefined && { skip: options.skip }),
      ...(options.take !== undefined && { take: options.take }),
      ...(options.withDeleted !== undefined && { withDeleted: options.withDeleted }),
    });
  }

  // ─── Mutations ───────────────────────────────────────────────────

  async create(data: DeepPartial<T>): Promise<T> {
    const entity = this.repo.create(data);
    return this.repo.save(entity);
  }

  async createMany(data: DeepPartial<T>[]): Promise<T[]> {
    const entities = this.repo.create(data);
    return this.repo.save(entities);
  }

  async update(id: string, data: DeepPartial<T>): Promise<T> {
    // Use update() instead of save() to avoid TypeORM's save() ignoring null FK values.
    // See CLAUDE.md Top 10 #1.
    await this.repo.update(id, data as never);
    return this.findOneByOrFail({ id } as unknown as FindOptionsWhere<T>);
  }

  async delete(id: string): Promise<void> {
    await this.repo.delete(id);
  }

  async softDelete(id: string): Promise<void> {
    await this.repo.softDelete(id);
  }

  // ─── Utilities ───────────────────────────────────────────────────

  async count(where?: FindOptionsWhere<T>): Promise<number> {
    return this.repo.count({ ...(where !== undefined && { where }) });
  }

  async exists(where: FindOptionsWhere<T>): Promise<boolean> {
    const count = await this.repo.count({ where });
    return count > 0;
  }

  async deleteBy(where: FindOptionsWhere<T>): Promise<number> {
    const result = await this.repo.delete(where as never);
    return result.affected ?? 0;
  }
}
