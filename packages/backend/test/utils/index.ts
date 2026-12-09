/**
 * Test Utilities Index
 *
 * Central export for all test utilities.
 */

// Database utilities
export {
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
} from './database.utils';

// Test module utilities
export {
  createMockRepository,
  createTestingModule,
  createTestingModuleWithDb,
  createMockedTestingModule,
  createMockConfigService,
  createMockService,
  setupMockRepository,
  spyOnService,
  mockProvider,
  mockProviderFactory,
  mockProviderClass,
  getProvider,
  getRepositoryFromModule,
  MockRepository,
} from './test-module.utils';

// Cleanup utilities
export {
  deleteAllData,
  truncateAllTables,
  resetDatabase,
  isolateTest,
  cleanupByIds,
  cleanupWhere,
  createCleanupTracker,
  TestFixture,
  assertTableEmpty,
  assertDatabaseEmpty,
} from './cleanup.utils';

// Re-export existing helpers
export * from './test-helpers';
export * from './canvas-helpers';
export * from './websocket-helpers';
