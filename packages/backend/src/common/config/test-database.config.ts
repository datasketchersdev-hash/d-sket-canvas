/**
 * Test Database Configuration
 *
 * Provides separate database connection configuration for testing environment.
 * Features:
 * - Isolated test database connection
 * - Auto-sync schema for test DB
 * - Transaction rollback support for test isolation
 * - Connection pooling for parallel tests
 */

import { Injectable } from '@nestjs/common';
import { TypeOrmModuleOptions, TypeOrmOptionsFactory } from '@nestjs/typeorm';
import { DataSource, DataSourceOptions, QueryRunner, EntityManager } from 'typeorm';
import { config } from 'dotenv';

// Load test environment variables
config({ path: '.env.test' });

/**
 * Test database configuration options
 */
export interface TestDatabaseOptions {
  /** Enable schema synchronization (default: true) */
  synchronize?: boolean;
  /** Enable query logging (default: false) */
  logging?: boolean;
  /** Drop schema before sync (default: false) */
  dropSchema?: boolean;
  /** Connection pool size (default: 10) */
  poolSize?: number;
}

/**
 * Default test database configuration
 */
export const testDatabaseConfig: DataSourceOptions = {
  type: 'postgres',
  host: process.env.TEST_DATABASE_HOST || 'localhost',
  port: parseInt(process.env.TEST_DATABASE_PORT || '5433', 10),
  username: process.env.TEST_DATABASE_USER || 'test',
  password: process.env.TEST_DATABASE_PASSWORD || 'test',
  database: process.env.TEST_DATABASE_NAME || 'dsket_test',
  entities: [__dirname + '/../../entities/**/*.entity{.ts,.js}'],
  migrations: [__dirname + '/../../migrations/index.ts'],
  synchronize: true,
  dropSchema: false,
  logging: process.env.TEST_DATABASE_LOGGING === 'true',
  poolSize: 10,
  extra: {
    max: 10,
    min: 2,
    idleTimeoutMillis: 30000,
    connectionTimeoutMillis: 10000,
  },
};

/**
 * Test Database Service
 * Injectable service for TypeORM module configuration in tests
 */
@Injectable()
export class TestDatabaseConfigService implements TypeOrmOptionsFactory {
  createTypeOrmOptions(): TypeOrmModuleOptions {
    return {
      ...testDatabaseConfig,
      autoLoadEntities: true,
    };
  }
}

/**
 * Test DataSource for direct database access in tests
 */
let testDataSource: DataSource | null = null;

/**
 * Get or create the test DataSource singleton
 */
export async function getTestDataSource(options?: TestDatabaseOptions): Promise<DataSource> {
  if (testDataSource && testDataSource.isInitialized) {
    return testDataSource;
  }

  // Type assertion is safe here as testDatabaseConfig is already of type DataSourceOptions
  // and we're only adding optional properties. poolSize is not available for sqlite.
  const config = {
    ...testDatabaseConfig,
    synchronize: options?.synchronize ?? true,
    logging: options?.logging ?? false,
    dropSchema: options?.dropSchema ?? false,
  } as DataSourceOptions;

  testDataSource = new DataSource(config);
  await testDataSource.initialize();

  return testDataSource;
}

/**
 * Close the test DataSource connection
 */
export async function closeTestDataSource(): Promise<void> {
  if (testDataSource && testDataSource.isInitialized) {
    await testDataSource.destroy();
    testDataSource = null;
  }
}

/**
 * Transaction Manager for Test Isolation
 *
 * Wraps tests in transactions that are rolled back after completion,
 * ensuring test isolation without persistent data changes.
 */
export class TestTransactionManager {
  private queryRunner: QueryRunner | null = null;
  private dataSource: DataSource;

  constructor(dataSource: DataSource) {
    this.dataSource = dataSource;
  }

  /**
   * Start a new transaction for test isolation
   */
  async begin(): Promise<void> {
    this.queryRunner = this.dataSource.createQueryRunner();
    await this.queryRunner.connect();
    await this.queryRunner.startTransaction();
  }

  /**
   * Get the current query runner's manager for test operations
   */
  getManager(): EntityManager {
    if (!this.queryRunner) {
      throw new Error('Transaction not started. Call begin() first.');
    }
    return this.queryRunner.manager;
  }

  /**
   * Rollback the transaction to clean up test data
   */
  async rollback(): Promise<void> {
    if (this.queryRunner) {
      await this.queryRunner.rollbackTransaction();
      await this.queryRunner.release();
      this.queryRunner = null;
    }
  }

  /**
   * Commit the transaction (rarely used in tests)
   */
  async commit(): Promise<void> {
    if (this.queryRunner) {
      await this.queryRunner.commitTransaction();
      await this.queryRunner.release();
      this.queryRunner = null;
    }
  }
}

/**
 * Run a function within a transaction that gets rolled back
 *
 * @example
 * ```typescript
 * await runInTransaction(dataSource, async (manager) => {
 *   const user = await manager.save(User, { ... });
 *   // Test operations here
 *   // All changes are rolled back after this function completes
 * });
 * ```
 */
export async function runInTransaction<T>(
  dataSource: DataSource,
  fn: (manager: EntityManager) => Promise<T>,
): Promise<T> {
  const transactionManager = new TestTransactionManager(dataSource);
  await transactionManager.begin();

  try {
    const result = await fn(transactionManager.getManager());
    return result;
  } finally {
    await transactionManager.rollback();
  }
}

/**
 * Create a fresh test database (drop and recreate schema)
 */
export async function createFreshTestDatabase(): Promise<DataSource> {
  // Close existing connection if any
  await closeTestDataSource();

  // Get a new data source with dropSchema enabled
  const dataSource = await getTestDataSource({
    dropSchema: true,
    synchronize: true,
  });

  return dataSource;
}

/**
 * Synchronize test database schema without dropping
 */
export async function syncTestDatabaseSchema(): Promise<void> {
  const dataSource = await getTestDataSource();
  await dataSource.synchronize();
}

/**
 * Check if test database is connected
 */
export async function isTestDatabaseConnected(): Promise<boolean> {
  try {
    const dataSource = await getTestDataSource();
    return dataSource.isInitialized;
  } catch {
    return false;
  }
}

/**
 * Wait for test database to be ready
 */
export async function waitForTestDatabase(
  maxRetries: number = 30,
  retryInterval: number = 1000,
): Promise<void> {
  for (let i = 0; i < maxRetries; i++) {
    try {
      const dataSource = await getTestDataSource();
      await dataSource.query('SELECT 1');
      return;
    } catch (error) {
      if (i === maxRetries - 1) {
        throw new Error(`Test database not available after ${maxRetries} retries: ${error}`);
      }
      await new Promise(resolve => setTimeout(resolve, retryInterval));
    }
  }
}

export default testDatabaseConfig;
