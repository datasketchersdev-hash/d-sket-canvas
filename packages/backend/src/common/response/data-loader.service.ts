import { Injectable, Scope, Logger, InternalServerErrorException } from '@nestjs/common';
import DataLoader from 'dataloader';
import { Repository, ObjectLiteral, In, FindOptionsWhere } from 'typeorm';

/**
 * DataLoader factory function type
 */
export type DataLoaderFactory<K, V> = () => DataLoader<K, V | null>;

/**
 * Batch load function type
 */
export type BatchLoadFn<K, V> = (keys: readonly K[]) => Promise<(V | null)[]>;

/**
 * DataLoader Service
 *
 * Provides per-request caching and batching using the DataLoader pattern.
 * Solves the N+1 query problem by batching database queries.
 *
 * @example
 * ```typescript
 * // In a service
 * constructor(
 *   private readonly dataLoaderService: DataLoaderService,
 *   @InjectRepository(User) private userRepo: Repository<User>,
 * ) {}
 *
 * async getUser(id: string): Promise<User | null> {
 *   const loader = this.dataLoaderService.getLoader(
 *     'user',
 *     () => this.createUserLoader(),
 *   );
 *   return loader.load(id);
 * }
 *
 * private createUserLoader() {
 *   return new DataLoader<string, User | null>(async (ids) => {
 *     const users = await this.userRepo.find({ where: { id: In([...ids]) } });
 *     return ids.map(id => users.find(u => u.id === id) || null);
 *   });
 * }
 * ```
 */
@Injectable({ scope: Scope.REQUEST })
export class DataLoaderService {
  private readonly logger = new Logger(DataLoaderService.name);
  private readonly loaders = new Map<string, DataLoader<unknown, unknown>>();

  /**
   * Get or create a DataLoader for the given key
   *
   * @param key - Unique key for this loader type
   * @param factory - Factory function to create the loader if not exists
   * @returns DataLoader instance
   */
  getLoader<K, V>(key: string, factory: DataLoaderFactory<K, V>): DataLoader<K, V | null> {
    if (!this.loaders.has(key)) {
      this.logger.debug(`Creating DataLoader for key: ${key}`);
      this.loaders.set(key, factory());
    }
    return this.loaders.get(key)! as DataLoader<K, V | null>;
  }

  /**
   * Clear all loaders (useful for cache invalidation)
   */
  clearAll(): void {
    this.loaders.forEach(loader => loader.clearAll());
    this.logger.debug('Cleared all DataLoaders');
  }

  /**
   * Clear a specific loader
   *
   * @param key - Loader key to clear
   */
  clear(key: string): void {
    const loader = this.loaders.get(key);
    if (loader) {
      loader.clearAll();
      this.logger.debug(`Cleared DataLoader: ${key}`);
    }
  }

  /**
   * Prime a loader with a value (pre-populate cache)
   *
   * @param key - Loader key
   * @param id - Entity ID
   * @param value - Value to cache
   */
  prime<K, V>(key: string, id: K, value: V): void {
    const loader = this.loaders.get(key);
    if (loader) {
      loader.prime(id, value);
    }
  }
}

/**
 * Create a batch loader for a TypeORM repository
 *
 * @param repository - TypeORM repository
 * @param idField - Field name of the ID (default: 'id')
 * @returns Batch load function
 */
export function createBatchLoader<T extends ObjectLiteral>(
  repository: Repository<T>,
  idField: keyof T = 'id' as keyof T,
): BatchLoadFn<string, T> {
  return async (ids: readonly string[]): Promise<(T | null)[]> => {
    const entities = await repository.find({
      where: { [idField]: In([...ids]) } as FindOptionsWhere<T>,
    });

    // Map results back to the order of input IDs
    const entityMap = new Map(entities.map(e => [String(e[idField]), e]));
    return ids.map(id => entityMap.get(id) ?? null);
  };
}

/**
 * Create a batch loader with custom query
 *
 * @param loader - Custom loader function
 * @returns DataLoader instance
 */
export function createDataLoader<K, V>(
  loader: BatchLoadFn<K, V>,
  options?: DataLoader.Options<K, V | null>,
): DataLoader<K, V | null> {
  return new DataLoader(loader, {
    cache: true,
    ...options,
  });
}

/**
 * DataLoader options with common defaults
 */
export const defaultDataLoaderOptions: DataLoader.Options<unknown, unknown> = {
  cache: true,
  maxBatchSize: 1000,
  batchScheduleFn: callback => setTimeout(callback, 0),
};

/**
 * Create a relation batch loader
 *
 * Loads related entities efficiently by batching queries.
 *
 * @param repository - TypeORM repository of the related entity
 * @param foreignKey - Foreign key field in the related entity
 * @returns Batch load function
 *
 * @example
 * ```typescript
 * // Load all comments for posts
 * const commentLoader = createRelationBatchLoader(
 *   commentRepository,
 *   'postId',
 * );
 *
 * // Returns Comment[] for each postId
 * const commentsForPosts = await commentLoader(['post1', 'post2', 'post3']);
 * ```
 */
export function createRelationBatchLoader<T extends ObjectLiteral>(
  repository: Repository<T>,
  foreignKey: keyof T,
): BatchLoadFn<string, T[]> {
  return async (parentIds: readonly string[]): Promise<(T[] | null)[]> => {
    const entities = await repository.find({
      where: { [foreignKey]: In([...parentIds]) } as FindOptionsWhere<T>,
    });

    // Group entities by foreign key
    const groupedEntities = new Map<string, T[]>();
    for (const entity of entities) {
      const key = String(entity[foreignKey]);
      if (!groupedEntities.has(key)) {
        groupedEntities.set(key, []);
      }
      groupedEntities.get(key)!.push(entity);
    }

    // Return in order of input IDs
    return parentIds.map(id => groupedEntities.get(id) ?? []);
  };
}

/**
 * Decorator to inject a DataLoader into a service method
 *
 * Note: This decorator pattern is for documentation.
 * In practice, use DataLoaderService.getLoader() in your services.
 *
 * @param loaderKey - Unique key for the loader
 * @param factory - Factory function to create the loader
 */
export function UseDataLoader(_loaderKey: string): MethodDecorator {
  return function (
    target: object,
    propertyKey: string | symbol,
    descriptor: PropertyDescriptor,
  ): PropertyDescriptor {
    const originalMethod = descriptor.value;

    descriptor.value = async function (
      this: { dataLoaderService?: DataLoaderService },
      ...args: unknown[]
    ): Promise<unknown> {
      // This assumes the class has a dataLoaderService property
      const dataLoaderService: DataLoaderService | undefined = this.dataLoaderService;

      if (!dataLoaderService) {
        throw new InternalServerErrorException(
          `DataLoaderService not found in ${target.constructor.name}. ` +
            `Ensure it's injected and accessible as 'dataLoaderService'.`,
        );
      }

      return originalMethod.apply(this, args);
    };

    return descriptor;
  };
}
