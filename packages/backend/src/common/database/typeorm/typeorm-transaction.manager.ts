import { Injectable } from '@nestjs/common';
import { DataSource, EntityManager } from 'typeorm';
import { ITransactionManager, ITransactionalManager } from '../interfaces/transaction-manager.interface';
import { IBaseRepository } from '../interfaces/base-repository.interface';
import { IsolationLevel } from '../interfaces/find-options.interface';
import { TypeOrmBaseRepository } from './typeorm-base.repository';

/**
 * Transactional unit-of-work backed by TypeORM's EntityManager.
 *
 * Passed to the work callback; provides repository proxies bound
 * to the active transaction's EntityManager.
 */
class TypeOrmTransactionalManager implements ITransactionalManager {
  constructor(private readonly manager: EntityManager) {}

  getRepository<T>(entity: new (...args: unknown[]) => T): IBaseRepository<T> {
    // Returns a TypeOrmBaseRepository bound to the transactional EntityManager.
    // Module-specific repositories (e.g. TypeOrmCanvasRepository) that extend
    // TypeOrmBaseRepository can be obtained by passing their concrete class here,
    // but the simple generic base is sufficient for most transaction work.
    const repo = this.manager.getRepository(entity as never);
    return new TypeOrmBaseRepository(repo as never) as unknown as IBaseRepository<T>;
  }

  query(sql: string, params?: unknown[]): Promise<unknown[]> {
    return this.manager.query(sql, params) as Promise<unknown[]>;
  }
}

/**
 * TypeORM implementation of ITransactionManager.
 *
 * Wraps DataSource.transaction() so services never manage
 * QueryRunner connect/startTransaction/commit/rollback/release manually.
 */
@Injectable()
export class TypeOrmTransactionManager implements ITransactionManager {
  constructor(private readonly dataSource: DataSource) {}

  async run<R>(work: (manager: ITransactionalManager) => Promise<R>): Promise<R> {
    return this.dataSource.transaction(async (entityManager: EntityManager) => {
      const txManager = new TypeOrmTransactionalManager(entityManager);
      return work(txManager);
    });
  }

  async runWithIsolation<R>(
    isolation: IsolationLevel,
    work: (manager: ITransactionalManager) => Promise<R>,
  ): Promise<R> {
    return this.dataSource.transaction(isolation, async (entityManager: EntityManager) => {
      const txManager = new TypeOrmTransactionalManager(entityManager);
      return work(txManager);
    });
  }
}
