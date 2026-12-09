import { IBaseRepository } from './base-repository.interface';
import { IsolationLevel } from './find-options.interface';

/**
 * Transactional unit-of-work helper.
 *
 * Passed to the work callback inside ITransactionManager.run().
 * Allows callers to obtain Repository proxies that are bound to the
 * active transaction without leaking ORM-specific types.
 */
export interface ITransactionalManager {
  getRepository<T>(entity: new (...args: unknown[]) => T): IBaseRepository<T>;
  /**
   * Execute a raw SQL query within the active transaction.
   * Use for advisory locks, FOR UPDATE SELECT, and bulk UPDATE/DELETE
   * operations that cannot be expressed via IBaseRepository.
   *
   * @example
   * // Advisory lock
   * await tx.query('SELECT pg_advisory_xact_lock(hashtext($1))', [key]);
   * // SELECT FOR UPDATE (deadlock-safe ordering)
   * await tx.query('SELECT id FROM ... ORDER BY ... FOR UPDATE', [workspaceId]);
   */
  query(sql: string, params?: unknown[]): Promise<unknown[]>;
}

/**
 * Transaction manager interface.
 *
 * Abstracts queryRunner / DataSource.transaction() behind a clean callback-based API.
 * Services should depend on this interface rather than TypeORM's DataSource directly.
 */
export interface ITransactionManager {
  /**
   * Execute work inside a transaction with default isolation (READ COMMITTED).
   * Commits on success, rolls back on any thrown error.
   */
  run<R>(work: (manager: ITransactionalManager) => Promise<R>): Promise<R>;

  /**
   * Execute work inside a transaction with an explicit isolation level.
   */
  runWithIsolation<R>(
    isolation: IsolationLevel,
    work: (manager: ITransactionalManager) => Promise<R>,
  ): Promise<R>;
}
