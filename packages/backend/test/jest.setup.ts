/**
 * Jest Global Setup
 *
 * This file is executed before all tests.
 * Sets up the test database connection and global utilities.
 */

import { config } from 'dotenv';
import {
  setupTestDatabase,
  closeDatabase,
  isDatabaseAvailable,
  waitForDatabase,
} from './utils/database.utils';

// Load test environment variables
config({ path: '.env.test' });

// Increase test timeout for database operations
jest.setTimeout(30000);

// Global setup - runs once before all test suites
beforeAll(async () => {
  console.log('\n[Jest Setup] Initializing test environment...\n');

  // Check if database is available
  const dbAvailable = await isDatabaseAvailable();

  if (!dbAvailable) {
    console.log('[Jest Setup] Waiting for database to be ready...');
    try {
      await waitForDatabase(30, 1000);
      console.log('[Jest Setup] Database is ready');
    } catch (error) {
      console.error('[Jest Setup] Database connection failed:', error);
      console.error(
        '[Jest Setup] Make sure the test database is running:',
        '\n  docker compose -f docker/docker-compose.test.yml up -d',
      );
      throw error;
    }
  }

  // Initialize database connection
  try {
    await setupTestDatabase({
      synchronize: true,
      dropSchema: false,
      logging: false,
    });
    console.log('[Jest Setup] Test database connected');
  } catch (error) {
    console.error('[Jest Setup] Failed to connect to test database:', error);
    throw error;
  }
});

// Global teardown - runs once after all test suites
afterAll(async () => {
  console.log('\n[Jest Teardown] Cleaning up test environment...\n');

  try {
    await closeDatabase();
    console.log('[Jest Teardown] Database connection closed');
  } catch (error) {
    console.error('[Jest Teardown] Error closing database:', error);
  }
});

// Optional: Clean database before each test file
// Uncomment if you want complete isolation between test files
// beforeEach(async () => {
//   await cleanDatabase();
// });

// Global error handlers
process.on('unhandledRejection', (reason, promise) => {
  console.error('Unhandled Rejection at:', promise, 'reason:', reason);
});

process.on('uncaughtException', error => {
  console.error('Uncaught Exception:', error);
  process.exit(1);
});

// Extend Jest matchers if needed
declare global {
  namespace jest {
    interface Matchers<R> {
      toBeValidUUID(): R;
      toBeWithinRange(floor: number, ceiling: number): R;
    }
  }
}

// Custom matcher: Check if value is a valid UUID
expect.extend({
  toBeValidUUID(received: string) {
    const uuidRegex = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
    const pass = uuidRegex.test(received);

    return {
      message: () => `expected ${received} to ${pass ? 'not ' : ''}be a valid UUID`,
      pass,
    };
  },

  toBeWithinRange(received: number, floor: number, ceiling: number) {
    const pass = received >= floor && received <= ceiling;

    return {
      message: () =>
        `expected ${received} to ${pass ? 'not ' : ''}be within range ${floor} - ${ceiling}`,
      pass,
    };
  },
});

// Mock console methods to reduce noise during tests (optional)
// Uncomment to silence console output during tests
// const originalConsole = { ...console };
// beforeAll(() => {
//   console.log = jest.fn();
//   console.info = jest.fn();
//   console.debug = jest.fn();
// });
// afterAll(() => {
//   console.log = originalConsole.log;
//   console.info = originalConsole.info;
//   console.debug = originalConsole.debug;
// });

export {};
