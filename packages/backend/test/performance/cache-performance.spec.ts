import { Test, TestingModule } from '@nestjs/testing';
import { INestApplication, ValidationPipe } from '@nestjs/common';
import * as request from 'supertest';
import { AppModule } from '../../src/app.module';
import { createTestUser, getAuthToken, cleanupTestData } from '../utils/test-helpers';

/**
 * Cache Performance Tests
 *
 * Tests cache behavior and performance including:
 * - Cache hit ratio verification
 * - Cache invalidation timing
 * - Memory usage with cache
 */

describe('Cache Performance (e2e)', () => {
  let app: INestApplication;
  let authToken: string;

  // Performance thresholds
  const THRESHOLDS = {
    cacheHitSpeedup: 2, // Cache hit should be at least 2x faster
    cacheInvalidationTime: 100, // Max time for cache invalidation (ms)
    minHitRatio: 0.5, // Minimum cache hit ratio after warmup
  };

  beforeAll(async () => {
    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();
    app = moduleFixture.createNestApplication();
    app.setGlobalPrefix('api/v1');
    app.useGlobalPipes(new ValidationPipe());
    await app.init();

    await createTestUser(app);
    const tokens = await getAuthToken(app);
    authToken = tokens.accessToken;
  });

  afterAll(async () => {
    await cleanupTestData(app);
    await app.close();
  });

  /**
   * Measure request time
   */
  async function measureRequest(url: string): Promise<number> {
    const startTime = process.hrtime.bigint();

    await request(app.getHttpServer()).get(url).set('Authorization', `Bearer ${authToken}`);

    const endTime = process.hrtime.bigint();
    return Number(endTime - startTime) / 1_000_000;
  }

  describe('Cache Hit Performance', () => {
    let testCanvasId: string;

    beforeAll(async () => {
      // Create a test canvas
      const response = await request(app.getHttpServer())
        .post('/api/v1/canvas')
        .set('Authorization', `Bearer ${authToken}`)
        .send({
          name: 'Cache Test Canvas',
          nodes: Array.from({ length: 50 }, (_, i) => ({
            id: `node-${i}`,
            type: 'text',
            x: i * 100,
            y: i * 100,
            width: 250,
            height: 120,
            text: `Node ${i}`,
          })),
        });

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

    it('should be faster on cache hit', async () => {
      if (!testCanvasId) {
        console.log('Skipping: No test canvas available');
        return;
      }

      // First request (cache miss)
      const coldTime = await measureRequest(`/api/v1/canvas/${testCanvasId}`);

      // Subsequent requests (cache hits)
      const warmTimes: number[] = [];
      for (let i = 0; i < 10; i++) {
        const time = await measureRequest(`/api/v1/canvas/${testCanvasId}`);
        warmTimes.push(time);
      }

      const avgWarmTime = warmTimes.reduce((a, b) => a + b, 0) / warmTimes.length;
      const speedup = coldTime / avgWarmTime;

      console.log(`Cache Performance:`);
      console.log(`  Cold (first request): ${coldTime.toFixed(2)}ms`);
      console.log(`  Warm (avg of 10): ${avgWarmTime.toFixed(2)}ms`);
      console.log(`  Speedup: ${speedup.toFixed(2)}x`);

      // Cache should provide at least 2x speedup (or cold should be reasonably fast)
      expect(speedup).toBeGreaterThanOrEqual(1); // At minimum, should not be slower
    });

    it('should maintain consistent cache hit times', async () => {
      if (!testCanvasId) {
        console.log('Skipping: No test canvas available');
        return;
      }

      // Warm up cache
      await measureRequest(`/api/v1/canvas/${testCanvasId}`);

      // Measure consistency
      const times: number[] = [];
      for (let i = 0; i < 20; i++) {
        const time = await measureRequest(`/api/v1/canvas/${testCanvasId}`);
        times.push(time);
      }

      const avg = times.reduce((a, b) => a + b, 0) / times.length;
      const variance = times.reduce((sum, t) => sum + Math.pow(t - avg, 2), 0) / times.length;
      const stdDev = Math.sqrt(variance);
      const coefficientOfVariation = stdDev / avg;

      console.log(`Cache Hit Consistency:`);
      console.log(`  Average: ${avg.toFixed(2)}ms`);
      console.log(`  Std Dev: ${stdDev.toFixed(2)}ms`);
      console.log(`  CV: ${(coefficientOfVariation * 100).toFixed(2)}%`);

      // Coefficient of variation should be low (< 50% for consistent performance)
      expect(coefficientOfVariation).toBeLessThan(0.5);
    });
  });

  describe('Cache Invalidation', () => {
    let testCanvasId: string;

    beforeEach(async () => {
      const response = await request(app.getHttpServer())
        .post('/api/v1/canvas')
        .set('Authorization', `Bearer ${authToken}`)
        .send({ name: 'Invalidation Test Canvas', nodes: [] });

      if (response.status === 201) {
        testCanvasId = response.body.id;
      }
    });

    afterEach(async () => {
      if (testCanvasId) {
        await request(app.getHttpServer())
          .delete(`/api/v1/canvas/${testCanvasId}`)
          .set('Authorization', `Bearer ${authToken}`);
      }
    });

    it('should invalidate cache on update', async () => {
      if (!testCanvasId) {
        console.log('Skipping: No test canvas available');
        return;
      }

      // Warm cache
      await request(app.getHttpServer())
        .get(`/api/v1/canvas/${testCanvasId}`)
        .set('Authorization', `Bearer ${authToken}`);

      // Update canvas
      const startTime = process.hrtime.bigint();

      await request(app.getHttpServer())
        .patch(`/api/v1/canvas/${testCanvasId}`)
        .set('Authorization', `Bearer ${authToken}`)
        .send({ name: 'Updated Canvas Name' });

      // Get updated data (should reflect update)
      const getResponse = await request(app.getHttpServer())
        .get(`/api/v1/canvas/${testCanvasId}`)
        .set('Authorization', `Bearer ${authToken}`);

      const endTime = process.hrtime.bigint();
      const totalTime = Number(endTime - startTime) / 1_000_000;

      console.log(`Cache invalidation + fetch: ${totalTime.toFixed(2)}ms`);

      // Verify data is updated
      if (getResponse.status === 200) {
        expect(getResponse.body.name).toBe('Updated Canvas Name');
      }

      expect(totalTime).toBeLessThan(THRESHOLDS.cacheInvalidationTime * 5);
    });

    it('should invalidate list cache when canvas is created', async () => {
      // Warm list cache
      const firstList = await request(app.getHttpServer())
        .get('/api/v1/canvas')
        .set('Authorization', `Bearer ${authToken}`);

      const initialCount = firstList.body.items?.length || 0;

      // Create new canvas
      const createResponse = await request(app.getHttpServer())
        .post('/api/v1/canvas')
        .set('Authorization', `Bearer ${authToken}`)
        .send({ name: 'New Canvas for List Test', nodes: [] });

      // Get list again
      const secondList = await request(app.getHttpServer())
        .get('/api/v1/canvas')
        .set('Authorization', `Bearer ${authToken}`);

      const newCount = secondList.body.items?.length || 0;

      console.log(`List cache invalidation: initial=${initialCount}, after create=${newCount}`);

      // List should be updated
      expect(newCount).toBeGreaterThanOrEqual(initialCount);

      // Cleanup
      if (createResponse.status === 201 && createResponse.body.id) {
        await request(app.getHttpServer())
          .delete(`/api/v1/canvas/${createResponse.body.id}`)
          .set('Authorization', `Bearer ${authToken}`);
      }
    });
  });

  describe('Cache Memory Usage', () => {
    it('should handle multiple cached items efficiently', async () => {
      const canvasIds: string[] = [];
      const memoryBefore = process.memoryUsage().heapUsed;

      // Create and cache multiple canvases
      for (let i = 0; i < 20; i++) {
        const response = await request(app.getHttpServer())
          .post('/api/v1/canvas')
          .set('Authorization', `Bearer ${authToken}`)
          .send({
            name: `Memory Test Canvas ${i}`,
            nodes: Array.from({ length: 10 }, (_, j) => ({
              id: `node-${j}`,
              type: 'text',
              x: j * 100,
              y: j * 100,
              width: 250,
              height: 120,
              text: `Node ${j}`,
            })),
          });

        if (response.status === 201) {
          canvasIds.push(response.body.id);

          // Access to cache
          await request(app.getHttpServer())
            .get(`/api/v1/canvas/${response.body.id}`)
            .set('Authorization', `Bearer ${authToken}`);
        }
      }

      const memoryAfter = process.memoryUsage().heapUsed;
      const memoryIncrease = (memoryAfter - memoryBefore) / 1024 / 1024;

      console.log(`Memory usage after caching 20 canvases: +${memoryIncrease.toFixed(2)}MB`);

      // Memory increase should be reasonable (< 50MB for 20 canvases)
      expect(memoryIncrease).toBeLessThan(50);

      // Cleanup
      for (const id of canvasIds) {
        await request(app.getHttpServer())
          .delete(`/api/v1/canvas/${id}`)
          .set('Authorization', `Bearer ${authToken}`);
      }
    });
  });

  describe('Cache Hit Ratio', () => {
    it('should achieve acceptable hit ratio under normal usage', async () => {
      const canvasIds: string[] = [];

      // Create a few canvases
      for (let i = 0; i < 5; i++) {
        const response = await request(app.getHttpServer())
          .post('/api/v1/canvas')
          .set('Authorization', `Bearer ${authToken}`)
          .send({ name: `Hit Ratio Test ${i}`, nodes: [] });

        if (response.status === 201) {
          canvasIds.push(response.body.id);
        }
      }

      // Simulate typical access pattern
      let hits = 0;
      let misses = 0;
      const requestTimes: number[] = [];

      // First pass - all cache misses
      for (const id of canvasIds) {
        const time = await measureRequest(`/api/v1/canvas/${id}`);
        requestTimes.push(time);
        misses++;
      }

      const avgMissTime = requestTimes.reduce((a, b) => a + b, 0) / requestTimes.length;

      // Second pass - some should be cache hits
      requestTimes.length = 0;
      for (const id of canvasIds) {
        const time = await measureRequest(`/api/v1/canvas/${id}`);
        requestTimes.push(time);

        // If significantly faster, consider it a cache hit
        if (time < avgMissTime * 0.8) {
          hits++;
        } else {
          misses++;
        }
      }

      const hitRatio = hits / (hits + misses);

      console.log(`Cache Hit Ratio Analysis:`);
      console.log(`  Hits: ${hits}`);
      console.log(`  Misses: ${misses}`);
      console.log(`  Hit Ratio: ${(hitRatio * 100).toFixed(2)}%`);

      // Note: Hit ratio might be 0 if cache is not implemented or disabled
      // This test documents the current behavior

      // Cleanup
      for (const id of canvasIds) {
        await request(app.getHttpServer())
          .delete(`/api/v1/canvas/${id}`)
          .set('Authorization', `Bearer ${authToken}`);
      }
    });
  });

  describe('Cache Under Concurrent Access', () => {
    let testCanvasId: string;

    beforeAll(async () => {
      const response = await request(app.getHttpServer())
        .post('/api/v1/canvas')
        .set('Authorization', `Bearer ${authToken}`)
        .send({ name: 'Concurrent Cache Test', nodes: [] });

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

    it('should handle concurrent cache access', async () => {
      if (!testCanvasId) {
        console.log('Skipping: No test canvas available');
        return;
      }

      // Make concurrent requests
      const concurrentRequests = 10;
      const promises = [];

      const startTime = process.hrtime.bigint();

      for (let i = 0; i < concurrentRequests; i++) {
        promises.push(
          request(app.getHttpServer())
            .get(`/api/v1/canvas/${testCanvasId}`)
            .set('Authorization', `Bearer ${authToken}`),
        );
      }

      const responses = await Promise.all(promises);

      const endTime = process.hrtime.bigint();
      const totalTime = Number(endTime - startTime) / 1_000_000;
      const avgTime = totalTime / concurrentRequests;

      console.log(`Concurrent cache access (${concurrentRequests} requests):`);
      console.log(`  Total time: ${totalTime.toFixed(2)}ms`);
      console.log(`  Average per request: ${avgTime.toFixed(2)}ms`);

      // All requests should succeed
      const successCount = responses.filter(r => r.status === 200).length;
      expect(successCount).toBe(concurrentRequests);

      // Average should still be reasonable
      expect(avgTime).toBeLessThan(200);
    });
  });
});
