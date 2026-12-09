/**
 * Data Cleanup Utilities
 *
 * Provides utilities for cleaning up test data safely,
 * respecting foreign key constraints and providing test isolation.
 */

import { DataSource, EntityManager, ObjectType } from 'typeorm';
import { getDataSource } from './database.utils';

/**
 * Table deletion order respecting foreign key constraints
 * Listed from most dependent to least dependent
 */
const TABLE_DELETION_ORDER = [
  // Session and token tables
  'canvas_sessions',
  'refresh_tokens',
  'sessions',

  // History and operation tables
  'canvas_history',
  'canvas_operations',
  'operation_conflicts',
  'operation_snapshots',
  'undo_stacks',

  // Permission and sharing tables
  'canvas_permissions',
  'share_links',
  'invitations',

  // Credit system tables
  'credit_transactions',
  'credits',

  // AI tables
  'ai_prompts',

  // Import/Export tables
  'import_history',
  'export_settings',

  // Team tables
  'team_members',
  'teams',

  // Workspace member tables
  'workspace_members',

  // Canvas and template tables
  'canvases',
  'canvas_templates',

  // Folder tables
  'folders',

  // Workspace tables
  'workspaces',

  // AI provider tables
  'ai_providers',

  // User tables (last due to many dependencies)
  'users',
];

/**
 * Delete all data from the database safely
 * Respects foreign key constraints by deleting in the correct order
 *
 * @param dataSource - Optional DataSource, uses default if not provided
 */
export async function deleteAllData(dataSource?: DataSource): Promise<void> {
  const ds = dataSource ?? getDataSource();

  // Get all tables that exist in the database
  const existingTables = await ds.query(`
    SELECT table_name
    FROM information_schema.tables
    WHERE table_schema = 'public'
    AND table_type = 'BASE TABLE'
  `);

  const tableNames = existingTables.map((t: any) => t.table_name);

  // Delete in order, skipping tables that don't exist
  for (const table of TABLE_DELETION_ORDER) {
    if (tableNames.includes(table)) {
      await ds.query(`DELETE FROM "${table}"`);
    }
  }

  // Delete any remaining tables not in our order list
  const remainingTables = tableNames.filter((t: string) => !TABLE_DELETION_ORDER.includes(t));

  for (const table of remainingTables) {
    try {
      await ds.query(`DELETE FROM "${table}"`);
    } catch (error) {
      // Ignore errors for tables with FK constraints
      console.warn(`Could not delete from ${table}:`, error);
    }
  }
}

/**
 * Truncate all tables with CASCADE
 * Faster than DELETE but resets sequences
 *
 * @param dataSource - Optional DataSource
 */
export async function truncateAllTables(dataSource?: DataSource): Promise<void> {
  const ds = dataSource ?? getDataSource();

  const tables = await ds.query(`
    SELECT table_name
    FROM information_schema.tables
    WHERE table_schema = 'public'
    AND table_type = 'BASE TABLE'
  `);

  const tableNames = tables.map((t: any) => `"${t.table_name}"`).join(', ');

  if (tableNames) {
    await ds.query(`TRUNCATE TABLE ${tableNames} CASCADE`);
  }
}

/**
 * Reset all auto-increment sequences to 1
 *
 * @param dataSource - Optional DataSource
 */
export async function resetSequences(dataSource?: DataSource): Promise<void> {
  const ds = dataSource ?? getDataSource();

  const sequences = await ds.query(`
    SELECT sequence_name
    FROM information_schema.sequences
    WHERE sequence_schema = 'public'
  `);

  for (const seq of sequences) {
    await ds.query(`ALTER SEQUENCE "${seq.sequence_name}" RESTART WITH 1`);
  }
}

/**
 * Reset database to clean state
 * Truncates all tables and resets sequences
 */
export async function resetDatabase(dataSource?: DataSource): Promise<void> {
  await truncateAllTables(dataSource);
  await resetSequences(dataSource);
}

/**
 * Run a test function in complete isolation
 * Creates a savepoint before and rolls back after
 *
 * @param fn - Test function to run
 * @returns Result of the test function
 */
export async function isolateTest<T>(fn: (manager: EntityManager) => Promise<T>): Promise<T> {
  const ds = getDataSource();
  const queryRunner = ds.createQueryRunner();

  await queryRunner.connect();
  await queryRunner.startTransaction();

  try {
    const result = await fn(queryRunner.manager);
    return result;
  } finally {
    await queryRunner.rollbackTransaction();
    await queryRunner.release();
  }
}

/**
 * Clean up specific entities by ID
 *
 * @param entity - Entity class
 * @param ids - Array of IDs to delete
 */
export async function cleanupByIds<T>(entity: ObjectType<T>, ids: string[]): Promise<void> {
  if (ids.length === 0) return;

  const ds = getDataSource();
  const repository = ds.getRepository(entity);
  await repository.delete(ids);
}

/**
 * Clean up entities matching a condition
 *
 * @param entity - Entity class
 * @param condition - Where condition
 */
export async function cleanupWhere<T>(entity: ObjectType<T>, condition: Partial<T>): Promise<void> {
  const ds = getDataSource();
  const repository = ds.getRepository(entity);
  await repository.delete(condition as any);
}

/**
 * Create a cleanup tracker for test suites
 *
 * @example
 * ```typescript
 * const cleanup = createCleanupTracker();
 *
 * beforeEach(() => cleanup.reset());
 * afterEach(() => cleanup.runAll());
 *
 * it('test', async () => {
 *   const user = await createUser();
 *   cleanup.track(User, user.id);
 * });
 * ```
 */
export function createCleanupTracker() {
  const tracked: Map<ObjectType<any>, string[]> = new Map();

  return {
    /**
     * Track an entity for cleanup
     */
    track<T>(entity: ObjectType<T>, id: string): void {
      const ids = tracked.get(entity) || [];
      ids.push(id);
      tracked.set(entity, ids);
    },

    /**
     * Track multiple entities
     */
    trackMany<T>(entity: ObjectType<T>, ids: string[]): void {
      const existing = tracked.get(entity) || [];
      tracked.set(entity, [...existing, ...ids]);
    },

    /**
     * Run all cleanup operations
     */
    async runAll(): Promise<void> {
      const ds = getDataSource();

      // Delete in reverse order of dependencies
      const entities = Array.from(tracked.keys());

      for (const entity of entities) {
        const ids = tracked.get(entity) || [];
        if (ids.length > 0) {
          const repository = ds.getRepository(entity);
          await repository.delete(ids);
        }
      }

      tracked.clear();
    },

    /**
     * Reset tracker without running cleanup
     */
    reset(): void {
      tracked.clear();
    },

    /**
     * Get tracked entity IDs
     */
    getTracked<T>(entity: ObjectType<T>): string[] {
      return tracked.get(entity) || [];
    },
  };
}

/**
 * Test fixture helper for creating and cleaning up test data
 *
 * @example
 * ```typescript
 * const fixture = new TestFixture();
 *
 * beforeAll(async () => {
 *   await fixture.setup(async (manager) => {
 *     fixture.user = await manager.save(User, { name: 'Test' });
 *   });
 * });
 *
 * afterAll(async () => {
 *   await fixture.teardown();
 * });
 * ```
 */
export class TestFixture {
  private cleanupFns: Array<() => Promise<void>> = [];
  private data: Record<string, any> = {};

  /**
   * Set fixture data
   */
  set<T>(key: string, value: T): T {
    this.data[key] = value;
    return value;
  }

  /**
   * Get fixture data
   */
  get<T>(key: string): T {
    return this.data[key] as T;
  }

  /**
   * Setup fixture with data creation
   */
  async setup(fn: (manager: EntityManager) => Promise<void>): Promise<void> {
    const ds = getDataSource();
    await fn(ds.manager);
  }

  /**
   * Add a cleanup function
   */
  onCleanup(fn: () => Promise<void>): void {
    this.cleanupFns.push(fn);
  }

  /**
   * Run all cleanup functions and clear data
   */
  async teardown(): Promise<void> {
    // Run cleanup functions in reverse order
    for (let i = this.cleanupFns.length - 1; i >= 0; i--) {
      await this.cleanupFns[i]();
    }
    this.cleanupFns = [];
    this.data = {};
  }

  /**
   * Clear data without running cleanup
   */
  clear(): void {
    this.data = {};
  }
}

/**
 * Verify that a table is empty
 */
export async function assertTableEmpty(tableName: string, dataSource?: DataSource): Promise<void> {
  const ds = dataSource ?? getDataSource();
  const result = await ds.query(`SELECT COUNT(*) as count FROM "${tableName}"`);
  const count = parseInt(result[0].count, 10);

  if (count !== 0) {
    throw new Error(`Table ${tableName} is not empty, has ${count} rows`);
  }
}

/**
 * Verify that all tables are empty
 */
export async function assertDatabaseEmpty(dataSource?: DataSource): Promise<void> {
  const ds = dataSource ?? getDataSource();
  const entities = ds.entityMetadatas;

  for (const entity of entities) {
    await assertTableEmpty(entity.tableName, ds);
  }
}

export default {
  deleteAllData,
  truncateAllTables,
  resetSequences,
  resetDatabase,
  isolateTest,
  cleanupByIds,
  cleanupWhere,
  createCleanupTracker,
  TestFixture,
  assertTableEmpty,
  assertDatabaseEmpty,
};
