/**
 * withAdvisoryLock — transaction-scoped advisory lock helper (#1181)
 *
 * PostgreSQL rejects `FOR UPDATE` (setLock('pessimistic_write')) when the
 * query builder also uses:
 *   - leftJoin / leftJoinAndSelect  →  "FOR UPDATE cannot be applied to the
 *                                        nullable side of an outer join"
 *   - Aggregate functions (SUM, COUNT, …)  →  "FOR UPDATE is not allowed
 *                                               with aggregate functions"
 *
 * Use this helper instead of setLock() whenever the query involves joins
 * or aggregates.  It calls pg_advisory_xact_lock(hashtext(key)) which:
 *   - Holds for the duration of the surrounding transaction (auto-released)
 *   - Serializes concurrent requests that share the same `key`
 *   - Works transparently alongside any query shape (joins, aggregates, …)
 *
 * Usage:
 *   await withAdvisoryLock(manager, `canvas:${canvasId}`, async () => {
 *     const row = await repo
 *       .createQueryBuilder('canvas')
 *       .leftJoinAndSelect('canvas.owner', 'owner')
 *       .where('canvas.id = :id', { id: canvasId })
 *       .getOne();
 *     // … mutate and save within the same transaction …
 *   });
 *
 * @param manager  Active TypeORM EntityManager (must be inside a transaction)
 * @param key      Scope key — callers with the same key block each other
 * @param fn       Async callback executed after the lock is acquired
 */
export async function withAdvisoryLock<T>(
  manager: { query: (sql: string, params?: unknown[]) => Promise<unknown> },
  key: string,
  fn: () => Promise<T>,
): Promise<T> {
  await manager.query('SELECT pg_advisory_xact_lock(hashtext($1))', [key]);
  return fn();
}
