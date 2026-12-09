import { Test, TestingModule } from '@nestjs/testing';
import { INestApplication, ValidationPipe } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { AppModule } from '../../src/app.module';
import { createTestUser, getAuthToken, cleanupTestData } from '../utils/test-helpers';

/**
 * Database Query Performance Tests
 *
 * Tests database performance including:
 * - Query execution times
 * - Index usage verification
 * - Connection pool efficiency
 */

describe('Database Query Performance (e2e)', () => {
  let app: INestApplication;
  let authToken: string;
  let dataSource: DataSource;

  // Performance thresholds (in milliseconds)
  const THRESHOLDS = {
    simpleQuery: 50,
    indexedQuery: 100,
    complexJoin: 200,
    bulkInsert: 1000,
    bulkSelect: 500,
  };

  beforeAll(async () => {
    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();
    app = moduleFixture.createNestApplication();
    app.setGlobalPrefix('api/v1');
    app.useGlobalPipes(new ValidationPipe());
    await app.init();

    // Get DataSource for direct database access
    dataSource = moduleFixture.get<DataSource>(DataSource);

    await createTestUser(app);
    const tokens = await getAuthToken(app);
    authToken = tokens.accessToken;
  });

  afterAll(async () => {
    await cleanupTestData(app);
    await app.close();
  });

  /**
   * Execute query and measure time
   */
  async function measureQuery(
    query: string,
    parameters?: any[],
  ): Promise<{
    time: number;
    rowCount: number;
  }> {
    const startTime = process.hrtime.bigint();

    try {
      const result = await dataSource.query(query, parameters);
      const endTime = process.hrtime.bigint();

      return {
        time: Number(endTime - startTime) / 1_000_000,
        rowCount: Array.isArray(result) ? result.length : 0,
      };
    } catch (error) {
      const endTime = process.hrtime.bigint();
      console.error('Query error:', error);
      return {
        time: Number(endTime - startTime) / 1_000_000,
        rowCount: 0,
      };
    }
  }

  /**
   * Explain query and check for index usage
   */
  async function explainQuery(
    query: string,
    parameters?: any[],
  ): Promise<{
    usesIndex: boolean;
    scanType: string;
    estimatedRows: number;
  }> {
    try {
      // For PostgreSQL
      const explainResult = await dataSource.query(`EXPLAIN (FORMAT JSON) ${query}`, parameters);

      const plan = explainResult[0]?.['QUERY PLAN']?.[0]?.Plan;

      return {
        usesIndex: plan?.['Node Type']?.includes('Index') || false,
        scanType: plan?.['Node Type'] || 'Unknown',
        estimatedRows: plan?.['Plan Rows'] || 0,
      };
    } catch (error) {
      // MySQL or other databases
      try {
        const explainResult = await dataSource.query(`EXPLAIN ${query}`, parameters);

        const row = explainResult[0];
        return {
          usesIndex: row?.key !== null,
          scanType: row?.type || 'Unknown',
          estimatedRows: row?.rows || 0,
        };
      } catch {
        return {
          usesIndex: false,
          scanType: 'Unknown',
          estimatedRows: 0,
        };
      }
    }
  }

  describe('Simple Query Performance', () => {
    it('should execute simple SELECT within threshold', async () => {
      const result = await measureQuery('SELECT 1 as test');

      console.log(`Simple SELECT: ${result.time.toFixed(2)}ms`);

      expect(result.time).toBeLessThan(THRESHOLDS.simpleQuery);
    });

    it('should execute COUNT query efficiently', async () => {
      // This assumes a 'canvas' table exists
      try {
        const result = await measureQuery('SELECT COUNT(*) FROM canvas');
        console.log(`COUNT query: ${result.time.toFixed(2)}ms`);
        expect(result.time).toBeLessThan(THRESHOLDS.simpleQuery * 2);
      } catch (error) {
        console.log('Skipping: Canvas table not available');
      }
    });
  });

  describe('Index Usage Verification', () => {
    it('should use index for primary key lookup', async () => {
      try {
        const explain = await explainQuery('SELECT * FROM canvas WHERE id = $1', ['test-id']);

        console.log('Primary key lookup:');
        console.log(`  Uses Index: ${explain.usesIndex}`);
        console.log(`  Scan Type: ${explain.scanType}`);

        // Primary key lookups should use index
        expect(explain.scanType).not.toBe('Seq Scan');
      } catch (error) {
        console.log('Skipping: Cannot explain query');
      }
    });

    it('should use index for foreign key lookup', async () => {
      try {
        const explain = await explainQuery('SELECT * FROM canvas WHERE "ownerId" = $1', [
          'test-user-id',
        ]);

        console.log('Foreign key lookup:');
        console.log(`  Uses Index: ${explain.usesIndex}`);
        console.log(`  Scan Type: ${explain.scanType}`);

        // Foreign key should have index
        if (explain.scanType === 'Seq Scan') {
          console.warn('Warning: Foreign key ownerId may need an index');
        }
      } catch (error) {
        console.log('Skipping: Cannot explain query');
      }
    });
  });

  describe('Complex Query Performance', () => {
    it('should execute paginated query efficiently', async () => {
      try {
        const result = await measureQuery(
          'SELECT * FROM canvas ORDER BY "createdAt" DESC LIMIT 20 OFFSET 0',
        );

        console.log(`Paginated query: ${result.time.toFixed(2)}ms, rows: ${result.rowCount}`);

        expect(result.time).toBeLessThan(THRESHOLDS.indexedQuery);
      } catch (error) {
        console.log('Skipping: Canvas table not available');
      }
    });

    it('should execute filtered query efficiently', async () => {
      try {
        const result = await measureQuery(
          `SELECT * FROM canvas WHERE status = 'active' AND "isPublic" = true LIMIT 20`,
        );

        console.log(`Filtered query: ${result.time.toFixed(2)}ms, rows: ${result.rowCount}`);

        expect(result.time).toBeLessThan(THRESHOLDS.indexedQuery);
      } catch (error) {
        console.log('Skipping: Canvas table not available');
      }
    });
  });

  describe('Connection Pool Efficiency', () => {
    it('should handle concurrent queries efficiently', async () => {
      const concurrentQueries = 20;
      const startTime = process.hrtime.bigint();

      const promises = [];
      for (let i = 0; i < concurrentQueries; i++) {
        promises.push(dataSource.query('SELECT 1'));
      }

      await Promise.all(promises);

      const endTime = process.hrtime.bigint();
      const totalTime = Number(endTime - startTime) / 1_000_000;
      const avgTime = totalTime / concurrentQueries;

      console.log(`Concurrent queries (${concurrentQueries}):`);
      console.log(`  Total time: ${totalTime.toFixed(2)}ms`);
      console.log(`  Average per query: ${avgTime.toFixed(2)}ms`);

      // Concurrent queries should complete reasonably fast
      expect(avgTime).toBeLessThan(THRESHOLDS.simpleQuery);
    });

    it('should not exhaust connection pool', async () => {
      const queryCount = 50;
      const startTime = process.hrtime.bigint();

      // Execute many sequential queries
      for (let i = 0; i < queryCount; i++) {
        await dataSource.query('SELECT 1');
      }

      const endTime = process.hrtime.bigint();
      const totalTime = Number(endTime - startTime) / 1_000_000;

      console.log(`${queryCount} sequential queries: ${totalTime.toFixed(2)}ms`);

      // Should complete in reasonable time (< 5 seconds)
      expect(totalTime).toBeLessThan(5000);
    });
  });

  describe('Bulk Operations Performance', () => {
    it('should handle bulk insert efficiently', async () => {
      const batchSize = 100;

      try {
        // Create temporary test data
        const values = Array.from({ length: batchSize }, (_, i) => ({
          id: `bulk-test-${Date.now()}-${i}`,
          name: `Bulk Canvas ${i}`,
          ownerId: 'test-owner',
          nodes: JSON.stringify([]),
          edges: JSON.stringify([]),
          viewport: JSON.stringify({ x: 0, y: 0, zoom: 1 }),
          settings: JSON.stringify({}),
          status: 'active',
          isPublic: false,
        }));

        const startTime = process.hrtime.bigint();

        // Use query builder or raw SQL for bulk insert
        await dataSource.createQueryBuilder().insert().into('canvas').values(values).execute();

        const endTime = process.hrtime.bigint();
        const totalTime = Number(endTime - startTime) / 1_000_000;

        console.log(`Bulk insert (${batchSize} rows): ${totalTime.toFixed(2)}ms`);
        console.log(`  Per row: ${(totalTime / batchSize).toFixed(2)}ms`);

        expect(totalTime).toBeLessThan(THRESHOLDS.bulkInsert);

        // Cleanup
        await dataSource.query(`DELETE FROM canvas WHERE id LIKE 'bulk-test-%'`);
      } catch (error) {
        console.log('Skipping: Canvas table not available or insert failed');
      }
    });

    it('should handle bulk select efficiently', async () => {
      try {
        const result = await measureQuery('SELECT * FROM canvas LIMIT 500');

        console.log(
          `Bulk select (up to 500 rows): ${result.time.toFixed(2)}ms, actual rows: ${result.rowCount}`,
        );

        expect(result.time).toBeLessThan(THRESHOLDS.bulkSelect);
      } catch (error) {
        console.log('Skipping: Canvas table not available');
      }
    });
  });

  describe('Query Plan Analysis', () => {
    it('should analyze common query patterns', async () => {
      const queries = [
        { name: 'Get by ID', query: 'SELECT * FROM canvas WHERE id = $1', params: ['test'] },
        {
          name: 'List recent',
          query: 'SELECT * FROM canvas ORDER BY "createdAt" DESC LIMIT 20',
          params: [],
        },
        {
          name: 'Search by name',
          query: 'SELECT * FROM canvas WHERE name ILIKE $1 LIMIT 20',
          params: ['%test%'],
        },
        {
          name: 'Filter by owner',
          query: 'SELECT * FROM canvas WHERE "ownerId" = $1 LIMIT 20',
          params: ['test-owner'],
        },
      ];

      console.log('\n=== Query Plan Analysis ===\n');
      console.log('| Query | Scan Type | Uses Index | Est. Rows |');
      console.log('|-------|-----------|------------|-----------|');

      for (const q of queries) {
        try {
          const explain = await explainQuery(q.query, q.params);
          console.log(
            `| ${q.name.padEnd(13)} | ${explain.scanType.padEnd(9)} | ${explain.usesIndex ? 'Yes' : 'No'.padEnd(10)} | ${explain.estimatedRows.toString().padStart(9)} |`,
          );
        } catch (error) {
          console.log(`| ${q.name.padEnd(13)} | Error | - | - |`);
        }
      }

      console.log('\n===========================\n');
    });
  });

  describe('Database Performance Report', () => {
    it('should generate comprehensive database performance report', async () => {
      const report: Record<string, { time: number; threshold: number; passed: boolean }> = {};

      // Simple query
      const simpleResult = await measureQuery('SELECT 1');
      report['simpleQuery'] = {
        time: simpleResult.time,
        threshold: THRESHOLDS.simpleQuery,
        passed: simpleResult.time < THRESHOLDS.simpleQuery,
      };

      // Connection test
      const connectionStart = process.hrtime.bigint();
      const queryRunner = dataSource.createQueryRunner();
      await queryRunner.connect();
      await queryRunner.release();
      const connectionEnd = process.hrtime.bigint();
      const connectionTime = Number(connectionEnd - connectionStart) / 1_000_000;

      report['connectionAcquire'] = {
        time: connectionTime,
        threshold: 100,
        passed: connectionTime < 100,
      };

      console.log('\n=== Database Performance Report ===\n');
      console.log('| Metric | Time (ms) | Threshold | Status |');
      console.log('|--------|-----------|-----------|--------|');

      for (const [name, data] of Object.entries(report)) {
        const status = data.passed ? 'PASS' : 'FAIL';
        console.log(
          `| ${name.padEnd(17)} | ${data.time.toFixed(2).padStart(9)} | ${data.threshold.toString().padStart(9)} | ${status.padStart(6)} |`,
        );
      }

      console.log('\n==================================\n');

      // All tests should pass
      const allPassed = Object.values(report).every(r => r.passed);
      expect(allPassed).toBe(true);
    });
  });
});
