import { Test, TestingModule } from '@nestjs/testing';
import { INestApplication, ValidationPipe } from '@nestjs/common';
import * as request from 'supertest';
import { AppModule } from '../../src/app.module';
import { createTestUser, getAuthToken, cleanupTestData } from '../utils/test-helpers';

/**
 * API Response Time Performance Tests
 *
 * Measures endpoint response times to ensure they meet performance thresholds.
 */

describe('API Response Time Performance (e2e)', () => {
  let app: INestApplication;
  let authToken: string;

  // Performance thresholds (in milliseconds)
  const THRESHOLDS = {
    simpleQuery: 200, // Simple GET requests
    complexQuery: 500, // Complex queries with joins/filters
    createOperation: 300, // POST requests
    updateOperation: 250, // PUT/PATCH requests
    deleteOperation: 200, // DELETE requests
    listWithPagination: 300,
    searchQuery: 400,
  };

  beforeAll(async () => {
    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();
    app = moduleFixture.createNestApplication();
    app.setGlobalPrefix('api/v1');
    app.useGlobalPipes(new ValidationPipe());
    await app.init();

    // Get auth token for authenticated requests
    await createTestUser(app);
    const tokens = await getAuthToken(app);
    authToken = tokens.accessToken;
  });

  afterAll(async () => {
    await cleanupTestData(app);
    await app.close();
  });

  /**
   * Measure response time for a request
   */
  async function measureResponseTime(
    method: 'get' | 'post' | 'put' | 'patch' | 'delete',
    url: string,
    body?: Record<string, unknown>,
  ): Promise<number> {
    const startTime = process.hrtime.bigint();

    const req = request(app.getHttpServer())
      [method](url)
      .set('Authorization', `Bearer ${authToken}`);

    if (body) {
      req.send(body);
    }

    await req;

    const endTime = process.hrtime.bigint();
    return Number(endTime - startTime) / 1_000_000; // Convert to milliseconds
  }

  /**
   * Run multiple iterations and get statistics
   */
  async function measureWithStats(
    method: 'get' | 'post' | 'put' | 'patch' | 'delete',
    url: string,
    body?: Record<string, unknown>,
    iterations: number = 10,
  ): Promise<{
    min: number;
    max: number;
    avg: number;
    p95: number;
    p99: number;
  }> {
    const times: number[] = [];

    for (let i = 0; i < iterations; i++) {
      const time = await measureResponseTime(method, url, body);
      times.push(time);
    }

    times.sort((a, b) => a - b);

    return {
      min: times[0],
      max: times[times.length - 1],
      avg: times.reduce((a, b) => a + b, 0) / times.length,
      p95: times[Math.floor(times.length * 0.95)],
      p99: times[Math.floor(times.length * 0.99)],
    };
  }

  describe('Simple Query Performance', () => {
    it('should respond to health check within threshold', async () => {
      const stats = await measureWithStats('get', '/api/v1/health');

      console.log(
        `Health check response time: avg=${stats.avg.toFixed(2)}ms, p95=${stats.p95.toFixed(2)}ms`,
      );

      expect(stats.avg).toBeLessThan(THRESHOLDS.simpleQuery);
      expect(stats.p95).toBeLessThan(THRESHOLDS.simpleQuery * 1.5);
    });

    it('should respond to canvas list within threshold', async () => {
      const stats = await measureWithStats('get', '/api/v1/canvas');

      console.log(
        `Canvas list response time: avg=${stats.avg.toFixed(2)}ms, p95=${stats.p95.toFixed(2)}ms`,
      );

      expect(stats.avg).toBeLessThan(THRESHOLDS.simpleQuery);
    });

    it('should respond to user profile within threshold', async () => {
      const stats = await measureWithStats('get', '/api/v1/auth/me');

      console.log(
        `User profile response time: avg=${stats.avg.toFixed(2)}ms, p95=${stats.p95.toFixed(2)}ms`,
      );

      expect(stats.avg).toBeLessThan(THRESHOLDS.simpleQuery);
    });
  });

  describe('Complex Query Performance', () => {
    it('should respond to paginated canvas list within threshold', async () => {
      const stats = await measureWithStats(
        'get',
        '/api/v1/canvas?page=1&limit=20&sort=createdAt&order=desc',
      );

      console.log(
        `Paginated list response time: avg=${stats.avg.toFixed(2)}ms, p95=${stats.p95.toFixed(2)}ms`,
      );

      expect(stats.avg).toBeLessThan(THRESHOLDS.listWithPagination);
    });

    it('should respond to canvas search within threshold', async () => {
      const stats = await measureWithStats('get', '/api/v1/canvas/search?q=test&status=active');

      console.log(
        `Search response time: avg=${stats.avg.toFixed(2)}ms, p95=${stats.p95.toFixed(2)}ms`,
      );

      expect(stats.avg).toBeLessThan(THRESHOLDS.searchQuery);
    });

    it('should respond to canvas with nodes within threshold', async () => {
      // First create a canvas with nodes
      const createResponse = await request(app.getHttpServer())
        .post('/api/v1/canvas')
        .set('Authorization', `Bearer ${authToken}`)
        .send({
          name: 'Performance Test Canvas',
          nodes: Array.from({ length: 100 }, (_, i) => ({
            id: `node-${i}`,
            type: 'text',
            x: i * 100,
            y: i * 100,
            width: 250,
            height: 120,
            text: `Node ${i}`,
          })),
        });

      if (createResponse.status === 201) {
        const canvasId = createResponse.body.id;
        const stats = await measureWithStats('get', `/api/v1/canvas/${canvasId}`);

        console.log(
          `Canvas with 100 nodes response time: avg=${stats.avg.toFixed(2)}ms, p95=${stats.p95.toFixed(2)}ms`,
        );

        expect(stats.avg).toBeLessThan(THRESHOLDS.complexQuery);

        // Cleanup
        await request(app.getHttpServer())
          .delete(`/api/v1/canvas/${canvasId}`)
          .set('Authorization', `Bearer ${authToken}`);
      }
    });
  });

  describe('Create Operation Performance', () => {
    it('should create canvas within threshold', async () => {
      const canvasIds: string[] = [];

      const times: number[] = [];
      for (let i = 0; i < 10; i++) {
        const startTime = process.hrtime.bigint();

        const response = await request(app.getHttpServer())
          .post('/api/v1/canvas')
          .set('Authorization', `Bearer ${authToken}`)
          .send({
            name: `Perf Test Canvas ${i}`,
            nodes: [],
          });

        const endTime = process.hrtime.bigint();
        times.push(Number(endTime - startTime) / 1_000_000);

        if (response.status === 201) {
          canvasIds.push(response.body.id);
        }
      }

      const avg = times.reduce((a, b) => a + b, 0) / times.length;
      console.log(`Create canvas response time: avg=${avg.toFixed(2)}ms`);

      expect(avg).toBeLessThan(THRESHOLDS.createOperation);

      // Cleanup
      for (const id of canvasIds) {
        await request(app.getHttpServer())
          .delete(`/api/v1/canvas/${id}`)
          .set('Authorization', `Bearer ${authToken}`);
      }
    });
  });

  describe('Update Operation Performance', () => {
    let testCanvasId: string;

    beforeAll(async () => {
      const response = await request(app.getHttpServer())
        .post('/api/v1/canvas')
        .set('Authorization', `Bearer ${authToken}`)
        .send({ name: 'Update Perf Test Canvas', nodes: [] });

      if (response.status === 201) {
        testCanvasId = response.body.id;
      }
    });

    afterAll(async () => {
      if (testCanvasId) {
        await request(app.getHttpServer())
          .delete(`/api/v1/canvas/${testCanvasId}`)
          .set('Authorization', `Bearer ${authToken}`);
      }
    });

    it('should update canvas within threshold', async () => {
      if (!testCanvasId) {
        console.log('Skipping: No test canvas available');
        return;
      }

      const stats = await measureWithStats('patch', `/api/v1/canvas/${testCanvasId}`, {
        name: 'Updated Canvas Name',
      });

      console.log(
        `Update canvas response time: avg=${stats.avg.toFixed(2)}ms, p95=${stats.p95.toFixed(2)}ms`,
      );

      expect(stats.avg).toBeLessThan(THRESHOLDS.updateOperation);
    });

    it('should update canvas with nodes within threshold', async () => {
      if (!testCanvasId) {
        console.log('Skipping: No test canvas available');
        return;
      }

      const nodes = Array.from({ length: 50 }, (_, i) => ({
        id: `node-${i}`,
        type: 'text',
        x: i * 100,
        y: i * 100,
        width: 250,
        height: 120,
        text: `Updated Node ${i}`,
      }));

      const stats = await measureWithStats('patch', `/api/v1/canvas/${testCanvasId}`, { nodes });

      console.log(
        `Update canvas with 50 nodes response time: avg=${stats.avg.toFixed(2)}ms, p95=${stats.p95.toFixed(2)}ms`,
      );

      expect(stats.avg).toBeLessThan(THRESHOLDS.complexQuery);
    });
  });

  describe('Delete Operation Performance', () => {
    it('should delete canvas within threshold', async () => {
      const times: number[] = [];

      for (let i = 0; i < 10; i++) {
        // Create canvas to delete
        const createResponse = await request(app.getHttpServer())
          .post('/api/v1/canvas')
          .set('Authorization', `Bearer ${authToken}`)
          .send({ name: `Delete Perf Test ${i}`, nodes: [] });

        if (createResponse.status === 201) {
          const canvasId = createResponse.body.id;

          const startTime = process.hrtime.bigint();

          await request(app.getHttpServer())
            .delete(`/api/v1/canvas/${canvasId}`)
            .set('Authorization', `Bearer ${authToken}`);

          const endTime = process.hrtime.bigint();
          times.push(Number(endTime - startTime) / 1_000_000);
        }
      }

      if (times.length > 0) {
        const avg = times.reduce((a, b) => a + b, 0) / times.length;
        console.log(`Delete canvas response time: avg=${avg.toFixed(2)}ms`);

        expect(avg).toBeLessThan(THRESHOLDS.deleteOperation);
      }
    });
  });

  describe('Performance Report', () => {
    it('should generate comprehensive performance report', async () => {
      const report: Record<
        string,
        { avg: number; p95: number; threshold: number; passed: boolean }
      > = {};

      // Health check
      const healthStats = await measureWithStats('get', '/api/v1/health');
      report['health'] = {
        avg: healthStats.avg,
        p95: healthStats.p95,
        threshold: THRESHOLDS.simpleQuery,
        passed: healthStats.avg < THRESHOLDS.simpleQuery,
      };

      // Canvas list
      const listStats = await measureWithStats('get', '/api/v1/canvas');
      report['canvasList'] = {
        avg: listStats.avg,
        p95: listStats.p95,
        threshold: THRESHOLDS.simpleQuery,
        passed: listStats.avg < THRESHOLDS.simpleQuery,
      };

      // Paginated list
      const paginatedStats = await measureWithStats('get', '/api/v1/canvas?page=1&limit=20');
      report['paginatedList'] = {
        avg: paginatedStats.avg,
        p95: paginatedStats.p95,
        threshold: THRESHOLDS.listWithPagination,
        passed: paginatedStats.avg < THRESHOLDS.listWithPagination,
      };

      console.log('\n=== API Response Time Report ===\n');
      console.log('| Endpoint | Avg (ms) | P95 (ms) | Threshold | Status |');
      console.log('|----------|----------|----------|-----------|--------|');

      for (const [name, data] of Object.entries(report)) {
        const status = data.passed ? 'PASS' : 'FAIL';
        console.log(
          `| ${name.padEnd(8)} | ${data.avg.toFixed(2).padStart(8)} | ${data.p95.toFixed(2).padStart(8)} | ${data.threshold.toString().padStart(9)} | ${status.padStart(6)} |`,
        );
      }

      console.log('\n================================\n');

      // All tests should pass
      const allPassed = Object.values(report).every(r => r.passed);
      expect(allPassed).toBe(true);
    });
  });
});
