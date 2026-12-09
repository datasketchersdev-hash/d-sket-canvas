/**
 * Database Test Utilities
 *
 * Provides utilities for setting up, managing, and cleaning test databases.
 */

import { DataSource, EntityManager, QueryRunner, ObjectType } from 'typeorm';
import {
  getTestDataSource,
  closeTestDataSource,
  TestTransactionManager,
  runInTransaction,
} from '../../src/common/config/test-database.config';

/**
 * Test database instance
 */
let testDataSource: DataSource | null = null;

/**
 * Setup test database connection
 *
 * @param options - Optional configuration overrides
 * @returns DataSource instance
 */
export async function setupTestDatabase(options?: {
  synchronize?: boolean;
  dropSchema?: boolean;
  logging?: boolean;
}): Promise<DataSource> {
  testDataSource = await getTestDataSource({
    synchronize: options?.synchronize ?? true,
    dropSchema: options?.dropSchema ?? false,
    logging: options?.logging ?? false,
  });

  return testDataSource;
}

/**
 * Get the current test data source
 */
export function getDataSource(): DataSource {
  if (!testDataSource || !testDataSource.isInitialized) {
    throw new Error('Test database not initialized. Call setupTestDatabase() first.');
  }
  return testDataSource;
}

/**
 * Clean up all tables in the database
 * Respects foreign key constraints by disabling them temporarily
 */
export async function cleanDatabase(): Promise<void> {
  const dataSource = getDataSource();

  const entities = dataSource.entityMetadatas;
  const tableNames = entities.map(entity => `"${entity.tableName}"`).join(', ');

  if (tableNames.length === 0) return;

  await dataSource.query(`TRUNCATE TABLE ${tableNames} CASCADE`);
}

/**
 * Close the test database connection
 */
export async function closeDatabase(): Promise<void> {
  await closeTestDataSource();
  testDataSource = null;
}

/**
 * Run a test function within a transaction that gets rolled back
 *
 * @param fn - Test function to run
 * @returns Result of the test function
 *
 * @example
 * ```typescript
 * await runTestInTransaction(async (manager) => {
 *   const user = await manager.save(User, { name: 'Test' });
 *   expect(user.id).toBeDefined();
 *   // All changes are rolled back after this
 * });
 * ```
 */
export async function runTestInTransaction<T>(
  fn: (manager: EntityManager) => Promise<T>,
): Promise<T> {
  const dataSource = getDataSource();
  return runInTransaction(dataSource, fn);
}

/**
 * Create a query runner for manual transaction control
 */
export async function createQueryRunner(): Promise<QueryRunner> {
  const dataSource = getDataSource();
  const queryRunner = dataSource.createQueryRunner();
  await queryRunner.connect();
  return queryRunner;
}

/**
 * Get a repository for an entity
 */
export function getRepository<T>(entity: ObjectType<T>) {
  const dataSource = getDataSource();
  return dataSource.getRepository(entity);
}

/**
 * Transaction wrapper for tests
 *
 * Creates a transaction at the start and rolls back at the end.
 * Use for test isolation.
 */
export class TestDatabaseTransaction {
  private transactionManager: TestTransactionManager;
  private dataSource: DataSource;

  constructor() {
    this.dataSource = getDataSource();
    this.transactionManager = new TestTransactionManager(this.dataSource);
  }

  /**
   * Start the transaction
   */
  async start(): Promise<void> {
    await this.transactionManager.begin();
  }

  /**
   * Get the entity manager for the transaction
   */
  getManager(): EntityManager {
    return this.transactionManager.getManager();
  }

  /**
   * Rollback the transaction
   */
  async rollback(): Promise<void> {
    await this.transactionManager.rollback();
  }
}

/**
 * Create a fresh database for testing
 * Drops all tables and recreates schema
 */
export async function createFreshDatabase(): Promise<DataSource> {
  await closeTestDataSource();
  return setupTestDatabase({ dropSchema: true, synchronize: true });
}

/**
 * Check if test database is available
 */
export async function isDatabaseAvailable(): Promise<boolean> {
  try {
    const ds = await getTestDataSource();
    await ds.query('SELECT 1');
    return true;
  } catch {
    return false;
  }
}

/**
 * Wait for database to be ready
 *
 * @param maxRetries - Maximum number of retries
 * @param interval - Interval between retries in ms
 */
export async function waitForDatabase(maxRetries = 30, interval = 1000): Promise<void> {
  for (let i = 0; i < maxRetries; i++) {
    if (await isDatabaseAvailable()) {
      return;
    }
    await new Promise(resolve => setTimeout(resolve, interval));
  }
  throw new Error('Database not available after maximum retries');
}

/**
 * Delete data from specific tables in the correct order
 *
 * @param tableNames - Array of table names to clean
 */
export async function deleteFromTables(tableNames: string[]): Promise<void> {
  const dataSource = getDataSource();

  for (const tableName of tableNames) {
    await dataSource.query(`DELETE FROM "${tableName}"`);
  }
}

/**
 * Reset auto-increment sequences for all tables
 */
export async function resetSequences(): Promise<void> {
  const dataSource = getDataSource();
  const entities = dataSource.entityMetadatas;

  for (const entity of entities) {
    const tableName = entity.tableName;

    // Check if table has a serial/identity column
    for (const column of entity.columns) {
      if (column.isGenerated && column.generationStrategy === 'increment') {
        await dataSource.query(
          `ALTER SEQUENCE IF EXISTS "${tableName}_${column.databaseName}_seq" RESTART WITH 1`,
        );
      }
    }
  }
}

/**
 * Get table row counts for debugging
 */
export async function getTableCounts(): Promise<Record<string, number>> {
  const dataSource = getDataSource();
  const entities = dataSource.entityMetadatas;
  const counts: Record<string, number> = {};

  for (const entity of entities) {
    const result = await dataSource.query(`SELECT COUNT(*) as count FROM "${entity.tableName}"`);
    counts[entity.tableName] = parseInt(result[0].count, 10);
  }

  return counts;
}

/**
 * Create database snapshot for comparison
 */
export async function createSnapshot(): Promise<Map<string, any[]>> {
  const dataSource = getDataSource();
  const entities = dataSource.entityMetadatas;
  const snapshot = new Map<string, any[]>();

  for (const entity of entities) {
    const rows = await dataSource.query(`SELECT * FROM "${entity.tableName}"`);
    snapshot.set(entity.tableName, rows);
  }

  return snapshot;
}

/**
 * Compare current database state with snapshot
 */
export async function compareWithSnapshot(
  snapshot: Map<string, any[]>,
): Promise<{ added: Record<string, number>; removed: Record<string, number> }> {
  const current = await createSnapshot();
  const added: Record<string, number> = {};
  const removed: Record<string, number> = {};

  for (const [table, originalRows] of snapshot) {
    const currentRows = current.get(table) || [];
    const diff = currentRows.length - originalRows.length;

    if (diff > 0) {
      added[table] = diff;
    } else if (diff < 0) {
      removed[table] = Math.abs(diff);
    }
  }

  return { added, removed };
}

export default {
  setupTestDatabase,
  getDataSource,
  cleanDatabase,
  closeDatabase,
  runTestInTransaction,
  createQueryRunner,
  getRepository,
  TestDatabaseTransaction,
  createFreshDatabase,
  isDatabaseAvailable,
  waitForDatabase,
  deleteFromTables,
  resetSequences,
  getTableCounts,
  createSnapshot,
  compareWithSnapshot,
};
