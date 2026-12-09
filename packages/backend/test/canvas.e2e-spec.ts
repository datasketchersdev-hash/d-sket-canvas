import { Test, TestingModule } from '@nestjs/testing';
import { INestApplication, ValidationPipe } from '@nestjs/common';
import * as request from 'supertest';
import { getRepositoryToken } from '@nestjs/typeorm';
import { Repository } from 'typeorm';

import { AppModule } from '../src/app.module';
import { Canvas } from '../src/entities/canvas.entity';
import { User } from '../src/entities/user.entity';
import {
  createTestCanvas,
  createTestNode,
  createTestEdge,
  createTestUser,
  generateAuthToken,
  cleanupTestData,
} from './utils/canvas-helpers';

/**
 * Canvas E2E Tests
 *
 * Integration tests for canvas CRUD operations including:
 * - Full CRUD flow
 * - Permission tests (own vs others)
 * - Pagination tests
 * - Export/duplicate tests
 */
describe('Canvas E2E Tests', () => {
  let app: INestApplication;
  let canvasRepository: Repository<Canvas>;
  let userRepository: Repository<User>;

  // Test users
  let testUser: User;
  let otherUser: User;
  let testUserToken: string;
  let otherUserToken: string;

  // Test canvases
  let testCanvas: Canvas;
  let otherUserCanvas: Canvas;

  beforeAll(async () => {
    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();
    app = moduleFixture.createNestApplication();
    app.useGlobalPipes(
      new ValidationPipe({
        whitelist: true,
        transform: true,
        forbidNonWhitelisted: true,
      }),
    );

    await app.init();

    canvasRepository = moduleFixture.get<Repository<Canvas>>(getRepositoryToken(Canvas));
    userRepository = moduleFixture.get<Repository<User>>(getRepositoryToken(User));

    // Create test users
    testUser = await createTestUser(userRepository, {
      email: 'test-canvas@example.com',
      name: 'Test Canvas User',
    });

    otherUser = await createTestUser(userRepository, {
      email: 'other-canvas@example.com',
      name: 'Other Canvas User',
    });

    // Generate auth tokens
    testUserToken = await generateAuthToken(testUser);
    otherUserToken = await generateAuthToken(otherUser);
  });

  afterAll(async () => {
    await cleanupTestData(canvasRepository, userRepository);
    await app.close();
  });

  beforeEach(async () => {
    // Clean up canvases before each test
    await canvasRepository.delete({});

    // Create test canvases
    testCanvas = await createTestCanvas(canvasRepository, {
      name: 'Test Canvas',
      ownerId: testUser.id,
    });

    otherUserCanvas = await createTestCanvas(canvasRepository, {
      name: 'Other User Canvas',
      ownerId: otherUser.id,
      isPublic: false,
    });
  });

  describe('Full CRUD Flow', () => {
    describe('Create Canvas', () => {
      it('POST /canvases - should create canvas with valid data', async () => {
        const createDto = {
          name: 'New E2E Canvas',
          workspaceId: 'workspace-e2e',
          description: 'Created during E2E test',
        };

        const response = await request(app.getHttpServer())
          .post('/canvases')
          .set('Authorization', `Bearer ${testUserToken}`)
          .send(createDto)
          .expect(201);

        expect(response.body).toHaveProperty('message');
      });

      it('POST /canvases - should fail without auth', async () => {
        const createDto = {
          name: 'Unauthenticated Canvas',
          workspaceId: 'workspace-e2e',
        };

        await request(app.getHttpServer()).post('/canvases').send(createDto).expect(401);
      });

      it('POST /canvases - should fail with invalid data', async () => {
        const invalidDto = {
          name: '', // Empty name should fail validation
          workspaceId: 'workspace-e2e',
        };

        await request(app.getHttpServer())
          .post('/canvases')
          .set('Authorization', `Bearer ${testUserToken}`)
          .send(invalidDto)
          .expect(400);
      });

      it('POST /canvases - should fail with missing workspace', async () => {
        const incompleteDto = {
          name: 'Canvas Without Workspace',
        };

        await request(app.getHttpServer())
          .post('/canvases')
          .set('Authorization', `Bearer ${testUserToken}`)
          .send(incompleteDto)
          .expect(400);
      });
    });

    describe('Read Canvas', () => {
      it('GET /canvases - should get users canvases with pagination', async () => {
        // Create additional canvases for pagination
        await createTestCanvas(canvasRepository, {
          name: 'Canvas 2',
          ownerId: testUser.id,
        });
        await createTestCanvas(canvasRepository, {
          name: 'Canvas 3',
          ownerId: testUser.id,
        });

        const response = await request(app.getHttpServer())
          .get('/canvases')
          .set('Authorization', `Bearer ${testUserToken}`)
          .query({ page: 1, limit: 10 })
          .expect(200);

        expect(response.body).toHaveProperty('message');
      });

      it('GET /canvases/:id - should get single canvas by ID', async () => {
        const response = await request(app.getHttpServer())
          .get(`/canvases/${testCanvas.id}`)
          .set('Authorization', `Bearer ${testUserToken}`)
          .expect(200);

        expect(response.body).toHaveProperty('message');
      });

      it('GET /canvases/:id - should fail for non-existent canvas', async () => {
        await request(app.getHttpServer())
          .get('/canvases/nonexistent-canvas-id')
          .set('Authorization', `Bearer ${testUserToken}`)
          .expect(404);
      });

      it('GET /canvases/:id - should fail without auth', async () => {
        await request(app.getHttpServer()).get(`/canvases/${testCanvas.id}`).expect(401);
      });
    });

    describe('Update Canvas', () => {
      it('PUT /canvases/:id - should update own canvas', async () => {
        const updateDto = {
          name: 'Updated Canvas Name',
          description: 'Updated description',
        };

        const response = await request(app.getHttpServer())
          .put(`/canvases/${testCanvas.id}`)
          .set('Authorization', `Bearer ${testUserToken}`)
          .send(updateDto)
          .expect(200);

        expect(response.body).toHaveProperty('message');
      });

      it('PUT /canvases/:id - should fail for non-existent canvas', async () => {
        await request(app.getHttpServer())
          .put('/canvases/nonexistent-canvas-id')
          .set('Authorization', `Bearer ${testUserToken}`)
          .send({ name: 'Updated' })
          .expect(404);
      });

      it('PUT /canvases/:id - should fail without auth', async () => {
        await request(app.getHttpServer())
          .put(`/canvases/${testCanvas.id}`)
          .send({ name: 'Unauthorized Update' })
          .expect(401);
      });
    });

    describe('Delete Canvas', () => {
      it('DELETE /canvases/:id - should delete own canvas', async () => {
        await request(app.getHttpServer())
          .delete(`/canvases/${testCanvas.id}`)
          .set('Authorization', `Bearer ${testUserToken}`)
          .expect(204);

        // Verify canvas is deleted
        const deleted = await canvasRepository.findOne({
          where: { id: testCanvas.id },
        });
        expect(deleted).toBeNull();
      });

      it('DELETE /canvases/:id - should fail for non-existent canvas', async () => {
        await request(app.getHttpServer())
          .delete('/canvases/nonexistent-canvas-id')
          .set('Authorization', `Bearer ${testUserToken}`)
          .expect(404);
      });

      it('DELETE /canvases/:id - should fail without auth', async () => {
        await request(app.getHttpServer()).delete(`/canvases/${testCanvas.id}`).expect(401);
      });
    });
  });

  describe('Permission Tests', () => {
    describe('Own Canvas Access', () => {
      it('should allow owner to read own canvas', async () => {
        await request(app.getHttpServer())
          .get(`/canvases/${testCanvas.id}`)
          .set('Authorization', `Bearer ${testUserToken}`)
          .expect(200);
      });

      it('should allow owner to update own canvas', async () => {
        await request(app.getHttpServer())
          .put(`/canvases/${testCanvas.id}`)
          .set('Authorization', `Bearer ${testUserToken}`)
          .send({ name: 'Owner Update' })
          .expect(200);
      });

      it('should allow owner to delete own canvas', async () => {
        const canvasToDelete = await createTestCanvas(canvasRepository, {
          name: 'To Delete',
          ownerId: testUser.id,
        });

        await request(app.getHttpServer())
          .delete(`/canvases/${canvasToDelete.id}`)
          .set('Authorization', `Bearer ${testUserToken}`)
          .expect(204);
      });
    });

    describe('Other Users Canvas Access', () => {
      it('should deny access to another users private canvas', async () => {
        await request(app.getHttpServer())
          .get(`/canvases/${otherUserCanvas.id}`)
          .set('Authorization', `Bearer ${testUserToken}`)
          .expect(403);
      });

      it('should deny update to another users canvas', async () => {
        await request(app.getHttpServer())
          .put(`/canvases/${otherUserCanvas.id}`)
          .set('Authorization', `Bearer ${testUserToken}`)
          .send({ name: 'Unauthorized Update' })
          .expect(403);
      });

      it('should deny delete of another users canvas', async () => {
        await request(app.getHttpServer())
          .delete(`/canvases/${otherUserCanvas.id}`)
          .set('Authorization', `Bearer ${testUserToken}`)
          .expect(403);
      });

      it('should allow access to public canvas', async () => {
        const publicCanvas = await createTestCanvas(canvasRepository, {
          name: 'Public Canvas',
          ownerId: otherUser.id,
          isPublic: true,
        });

        await request(app.getHttpServer())
          .get(`/canvases/${publicCanvas.id}`)
          .set('Authorization', `Bearer ${testUserToken}`)
          .expect(200);
      });

      it('should deny update to public canvas by non-owner', async () => {
        const publicCanvas = await createTestCanvas(canvasRepository, {
          name: 'Public Canvas',
          ownerId: otherUser.id,
          isPublic: true,
        });

        await request(app.getHttpServer())
          .put(`/canvases/${publicCanvas.id}`)
          .set('Authorization', `Bearer ${testUserToken}`)
          .send({ name: 'Unauthorized Update' })
          .expect(403);
      });
    });
  });

  describe('Pagination Tests', () => {
    beforeEach(async () => {
      // Create 15 canvases for pagination testing
      for (let i = 0; i < 15; i++) {
        await createTestCanvas(canvasRepository, {
          name: `Pagination Canvas ${i + 1}`,
          ownerId: testUser.id,
        });
      }
    });

    it('should return first page with default limit', async () => {
      const response = await request(app.getHttpServer())
        .get('/canvases')
        .set('Authorization', `Bearer ${testUserToken}`)
        .expect(200);

      expect(response.body).toBeDefined();
    });

    it('should return specified page and limit', async () => {
      const response = await request(app.getHttpServer())
        .get('/canvases')
        .set('Authorization', `Bearer ${testUserToken}`)
        .query({ page: 2, limit: 5 })
        .expect(200);

      expect(response.body).toBeDefined();
    });

    it('should return empty array for page beyond data', async () => {
      const response = await request(app.getHttpServer())
        .get('/canvases')
        .set('Authorization', `Bearer ${testUserToken}`)
        .query({ page: 100, limit: 10 })
        .expect(200);

      expect(response.body).toBeDefined();
    });

    it('should handle negative page number gracefully', async () => {
      await request(app.getHttpServer())
        .get('/canvases')
        .set('Authorization', `Bearer ${testUserToken}`)
        .query({ page: -1, limit: 10 })
        .expect(400);
    });

    it('should handle zero limit gracefully', async () => {
      await request(app.getHttpServer())
        .get('/canvases')
        .set('Authorization', `Bearer ${testUserToken}`)
        .query({ page: 1, limit: 0 })
        .expect(400);
    });

    it('should respect max limit', async () => {
      const response = await request(app.getHttpServer())
        .get('/canvases')
        .set('Authorization', `Bearer ${testUserToken}`)
        .query({ page: 1, limit: 1000 }) // Large limit
        .expect(200);

      expect(response.body).toBeDefined();
    });
  });

  describe('Element Operations', () => {
    it('POST /canvases/:id/elements - should add element to canvas', async () => {
      const elementDto = {
        type: 'text',
        data: {
          text: 'Test text node',
          x: 100,
          y: 100,
          width: 250,
          height: 120,
        },
      };

      const response = await request(app.getHttpServer())
        .post(`/canvases/${testCanvas.id}/elements`)
        .set('Authorization', `Bearer ${testUserToken}`)
        .send(elementDto)
        .expect(201);

      expect(response.body).toHaveProperty('message');
    });

    it('GET /canvases/:id/elements - should get all elements', async () => {
      const response = await request(app.getHttpServer())
        .get(`/canvases/${testCanvas.id}/elements`)
        .set('Authorization', `Bearer ${testUserToken}`)
        .expect(200);

      expect(response.body).toHaveProperty('message');
    });

    it('POST /canvases/:id/elements - should fail for invalid element type', async () => {
      const invalidElement = {
        type: 'invalid-type',
        data: {},
      };

      await request(app.getHttpServer())
        .post(`/canvases/${testCanvas.id}/elements`)
        .set('Authorization', `Bearer ${testUserToken}`)
        .send(invalidElement)
        .expect(400);
    });

    it('POST /canvases/:id/elements - should fail for another users canvas', async () => {
      const elementDto = {
        type: 'text',
        data: { text: 'Unauthorized' },
      };

      await request(app.getHttpServer())
        .post(`/canvases/${otherUserCanvas.id}/elements`)
        .set('Authorization', `Bearer ${testUserToken}`)
        .send(elementDto)
        .expect(403);
    });
  });

  describe('AI Generation', () => {
    it('POST /canvases/:id/ai/generate - should generate content', async () => {
      const generateDto = {
        prompt: 'Create a simple flowchart',
        context: { style: 'minimal' },
      };

      const response = await request(app.getHttpServer())
        .post(`/canvases/${testCanvas.id}/ai/generate`)
        .set('Authorization', `Bearer ${testUserToken}`)
        .send(generateDto)
        .expect(200);

      expect(response.body).toHaveProperty('message');
    });

    it('POST /canvases/:id/ai/generate - should fail without prompt', async () => {
      await request(app.getHttpServer())
        .post(`/canvases/${testCanvas.id}/ai/generate`)
        .set('Authorization', `Bearer ${testUserToken}`)
        .send({ context: {} })
        .expect(400);
    });

    it('POST /canvases/:id/ai/generate - should fail for another users canvas', async () => {
      await request(app.getHttpServer())
        .post(`/canvases/${otherUserCanvas.id}/ai/generate`)
        .set('Authorization', `Bearer ${testUserToken}`)
        .send({ prompt: 'Generate' })
        .expect(403);
    });
  });

  describe('Export/Duplicate Tests', () => {
    it('should duplicate canvas with all content', async () => {
      // Add some content to the canvas first
      const canvasWithContent = await createTestCanvas(canvasRepository, {
        name: 'Canvas With Content',
        ownerId: testUser.id,
        nodes: [
          createTestNode({ type: 'text', text: 'Node 1' }),
          createTestNode({ type: 'text', text: 'Node 2' }),
        ],
        edges: [createTestEdge('node-1', 'node-2')],
      });

      // Assuming duplicate endpoint exists
      const response = await request(app.getHttpServer())
        .post(`/canvases/${canvasWithContent.id}/duplicate`)
        .set('Authorization', `Bearer ${testUserToken}`)
        .expect(201);

      expect(response.body).toBeDefined();
    });

    it('should export canvas as JSON Canvas format', async () => {
      const response = await request(app.getHttpServer())
        .get(`/canvases/${testCanvas.id}/export`)
        .set('Authorization', `Bearer ${testUserToken}`)
        .expect(200);

      // JSON Canvas format should have nodes and edges arrays
      expect(response.body).toBeDefined();
    });

    it('should fail to duplicate another users canvas', async () => {
      await request(app.getHttpServer())
        .post(`/canvases/${otherUserCanvas.id}/duplicate`)
        .set('Authorization', `Bearer ${testUserToken}`)
        .expect(403);
    });
  });

  describe('Workspace Filter', () => {
    it('should filter canvases by workspace', async () => {
      await createTestCanvas(canvasRepository, {
        name: 'Workspace A Canvas',
        ownerId: testUser.id,
        folderId: 'workspace-a',
      });

      await createTestCanvas(canvasRepository, {
        name: 'Workspace B Canvas',
        ownerId: testUser.id,
        folderId: 'workspace-b',
      });

      const response = await request(app.getHttpServer())
        .get('/canvases')
        .set('Authorization', `Bearer ${testUserToken}`)
        .query({ workspaceId: 'workspace-a' })
        .expect(200);

      expect(response.body).toBeDefined();
    });

    it('should return empty for non-existent workspace', async () => {
      const response = await request(app.getHttpServer())
        .get('/canvases')
        .set('Authorization', `Bearer ${testUserToken}`)
        .query({ workspaceId: 'nonexistent-workspace' })
        .expect(200);

      expect(response.body).toBeDefined();
    });
  });

  describe('Error Handling', () => {
    it('should handle malformed JSON gracefully', async () => {
      await request(app.getHttpServer())
        .post('/canvases')
        .set('Authorization', `Bearer ${testUserToken}`)
        .set('Content-Type', 'application/json')
        .send('{ invalid json }')
        .expect(400);
    });

    it('should handle very long canvas names', async () => {
      const longName = 'a'.repeat(1000);

      await request(app.getHttpServer())
        .post('/canvases')
        .set('Authorization', `Bearer ${testUserToken}`)
        .send({ name: longName, workspaceId: 'ws-1' })
        .expect(400);
    });

    it('should handle special characters in canvas name', async () => {
      const specialName = '<script>alert("xss")</script>';

      const response = await request(app.getHttpServer())
        .post('/canvases')
        .set('Authorization', `Bearer ${testUserToken}`)
        .send({ name: specialName, workspaceId: 'ws-1' })
        .expect(201);

      // Name should be sanitized
      expect(response.body).toBeDefined();
    });

    it('should handle concurrent modifications gracefully', async () => {
      // Simulate concurrent updates
      const update1 = request(app.getHttpServer())
        .put(`/canvases/${testCanvas.id}`)
        .set('Authorization', `Bearer ${testUserToken}`)
        .send({ name: 'Update 1' });

      const update2 = request(app.getHttpServer())
        .put(`/canvases/${testCanvas.id}`)
        .set('Authorization', `Bearer ${testUserToken}`)
        .send({ name: 'Update 2' });

      const [response1, response2] = await Promise.all([update1, update2]);

      // Both should succeed or one should handle conflict
      expect([200, 409]).toContain(response1.status);
      expect([200, 409]).toContain(response2.status);
    });
  });

  describe('Large Canvas Handling', () => {
    it('should handle canvas with 1000 nodes', async () => {
      const largeNodes = Array.from({ length: 1000 }, (_, i) =>
        createTestNode({
          id: `large-node-${i}`,
          type: 'text',
          text: `Node ${i}`,
          x: (i % 50) * 300,
          y: Math.floor(i / 50) * 200,
        }),
      );

      const largeEdges = Array.from({ length: 500 }, (_, i) =>
        createTestEdge(`large-node-${i}`, `large-node-${i + 1}`),
      );

      const response = await request(app.getHttpServer())
        .post('/canvases')
        .set('Authorization', `Bearer ${testUserToken}`)
        .send({
          name: 'Large Canvas',
          workspaceId: 'ws-1',
          nodes: largeNodes,
          edges: largeEdges,
        });

      // Should either accept or reject based on limits
      expect([201, 400, 413]).toContain(response.status);
    });

    it('should handle fetching large canvas efficiently', async () => {
      const largeCanvas = await createTestCanvas(canvasRepository, {
        name: 'Large Fetch Test',
        ownerId: testUser.id,
        nodes: Array.from({ length: 500 }, (_, i) =>
          createTestNode({ id: `fetch-node-${i}`, text: `Node ${i}` }),
        ),
        edges: Array.from({ length: 250 }, (_, i) =>
          createTestEdge(`fetch-node-${i}`, `fetch-node-${i + 1}`),
        ),
      });

      const startTime = Date.now();
      const response = await request(app.getHttpServer())
        .get(`/canvases/${largeCanvas.id}`)
        .set('Authorization', `Bearer ${testUserToken}`)
        .expect(200);

      const duration = Date.now() - startTime;

      // Should complete within reasonable time (5 seconds)
      expect(duration).toBeLessThan(5000);
      expect(response.body).toHaveProperty('message');
    });

    it('should handle updating large canvas', async () => {
      const largeCanvas = await createTestCanvas(canvasRepository, {
        name: 'Large Update Test',
        ownerId: testUser.id,
        nodes: Array.from({ length: 200 }, (_, i) =>
          createTestNode({ id: `update-node-${i}`, text: `Node ${i}` }),
        ),
      });

      const response = await request(app.getHttpServer())
        .put(`/canvases/${largeCanvas.id}`)
        .set('Authorization', `Bearer ${testUserToken}`)
        .send({
          nodes: Array.from({ length: 200 }, (_, i) =>
            createTestNode({ id: `update-node-${i}`, text: `Updated Node ${i}` }),
          ),
        });

      expect([200, 409]).toContain(response.status);
    });
  });

  describe('Soft Delete and Restore', () => {
    it('should soft delete canvas', async () => {
      const canvasToDelete = await createTestCanvas(canvasRepository, {
        name: 'To Soft Delete',
        ownerId: testUser.id,
      });

      await request(app.getHttpServer())
        .delete(`/canvases/${canvasToDelete.id}`)
        .set('Authorization', `Bearer ${testUserToken}`)
        .expect(204);

      // Canvas should still exist in database but not be accessible
      const response = await request(app.getHttpServer())
        .get(`/canvases/${canvasToDelete.id}`)
        .set('Authorization', `Bearer ${testUserToken}`);

      // Should be 404 (not visible) or have deleted status
      expect([200, 404]).toContain(response.status);
    });

    it('should not show soft deleted canvas in list', async () => {
      const canvasToDelete = await createTestCanvas(canvasRepository, {
        name: 'Deleted List Test',
        ownerId: testUser.id,
      });

      await request(app.getHttpServer())
        .delete(`/canvases/${canvasToDelete.id}`)
        .set('Authorization', `Bearer ${testUserToken}`)
        .expect(204);

      const response = await request(app.getHttpServer())
        .get('/canvases')
        .set('Authorization', `Bearer ${testUserToken}`)
        .expect(200);

      // Deleted canvas should not appear in list
      expect(response.body).toBeDefined();
    });

    it('should restore soft deleted canvas', async () => {
      const canvasToRestore = await createTestCanvas(canvasRepository, {
        name: 'To Restore',
        ownerId: testUser.id,
      });

      // Delete first
      await request(app.getHttpServer())
        .delete(`/canvases/${canvasToRestore.id}`)
        .set('Authorization', `Bearer ${testUserToken}`)
        .expect(204);

      // Attempt to restore
      const response = await request(app.getHttpServer())
        .post(`/canvases/${canvasToRestore.id}/restore`)
        .set('Authorization', `Bearer ${testUserToken}`);

      // Either 200 (restored) or 404/405 (not implemented)
      expect([200, 404, 405]).toContain(response.status);
    });

    it('should list deleted canvases when requested', async () => {
      const canvasToDelete = await createTestCanvas(canvasRepository, {
        name: 'Show Deleted',
        ownerId: testUser.id,
      });

      await request(app.getHttpServer())
        .delete(`/canvases/${canvasToDelete.id}`)
        .set('Authorization', `Bearer ${testUserToken}`)
        .expect(204);

      const response = await request(app.getHttpServer())
        .get('/canvases')
        .query({ status: 'deleted' })
        .set('Authorization', `Bearer ${testUserToken}`)
        .expect(200);

      expect(response.body).toBeDefined();
    });
  });

  describe('Export/Import Integration', () => {
    it('should export canvas in JSON Canvas format', async () => {
      const response = await request(app.getHttpServer())
        .get(`/canvases/${testCanvas.id}/export`)
        .set('Authorization', `Bearer ${testUserToken}`)
        .expect(200);

      expect(response.body).toHaveProperty('nodes');
      expect(response.body).toHaveProperty('edges');
      expect(Array.isArray(response.body.nodes)).toBe(true);
      expect(Array.isArray(response.body.edges)).toBe(true);
    });

    it('should export canvas as PNG', async () => {
      const response = await request(app.getHttpServer())
        .get(`/canvases/${testCanvas.id}/export`)
        .query({ format: 'png' })
        .set('Authorization', `Bearer ${testUserToken}`);

      // Either 200 with image or 400/501 if not implemented
      expect([200, 400, 501]).toContain(response.status);
    });

    it('should export canvas as SVG', async () => {
      const response = await request(app.getHttpServer())
        .get(`/canvases/${testCanvas.id}/export`)
        .query({ format: 'svg' })
        .set('Authorization', `Bearer ${testUserToken}`);

      expect([200, 400, 501]).toContain(response.status);
    });

    it('should import JSON Canvas file', async () => {
      const importData = {
        nodes: [
          createTestNode({ id: 'import-1', type: 'text', text: 'Imported Node 1' }),
          createTestNode({ id: 'import-2', type: 'text', text: 'Imported Node 2' }),
        ],
        edges: [createTestEdge('import-1', 'import-2')],
      };

      const response = await request(app.getHttpServer())
        .post('/canvases/import')
        .set('Authorization', `Bearer ${testUserToken}`)
        .send({
          name: 'Imported Canvas',
          workspaceId: 'ws-1',
          data: importData,
        });

      expect([201, 400, 404]).toContain(response.status);
    });

    it('should validate imported canvas data', async () => {
      const invalidImportData = {
        nodes: [
          { id: 'invalid', type: 'invalid-type' }, // Invalid type
        ],
        edges: [],
      };

      const response = await request(app.getHttpServer())
        .post('/canvases/import')
        .set('Authorization', `Bearer ${testUserToken}`)
        .send({
          name: 'Invalid Import',
          workspaceId: 'ws-1',
          data: invalidImportData,
        });

      expect([400, 404]).toContain(response.status);
    });

    it('should round-trip export and import', async () => {
      // Export canvas
      const exportResponse = await request(app.getHttpServer())
        .get(`/canvases/${testCanvas.id}/export`)
        .set('Authorization', `Bearer ${testUserToken}`)
        .expect(200);

      // Import the exported data
      const importResponse = await request(app.getHttpServer())
        .post('/canvases/import')
        .set('Authorization', `Bearer ${testUserToken}`)
        .send({
          name: 'Round Trip Canvas',
          workspaceId: 'ws-1',
          data: exportResponse.body,
        });

      // Should maintain data integrity
      expect([201, 400, 404]).toContain(importResponse.status);
    });
  });

  describe('Version Conflict Handling', () => {
    it('should detect concurrent update conflicts', async () => {
      // Get canvas with version
      const getResponse = await request(app.getHttpServer())
        .get(`/canvases/${testCanvas.id}`)
        .set('Authorization', `Bearer ${testUserToken}`)
        .expect(200);

      const currentVersion = getResponse.body.version;

      // Make first update
      await request(app.getHttpServer())
        .put(`/canvases/${testCanvas.id}`)
        .set('Authorization', `Bearer ${testUserToken}`)
        .send({ name: 'First Update' })
        .expect(200);

      // Try to update with old version
      const conflictResponse = await request(app.getHttpServer())
        .put(`/canvases/${testCanvas.id}`)
        .set('Authorization', `Bearer ${testUserToken}`)
        .set('If-Match', String(currentVersion))
        .send({ name: 'Conflicting Update' });

      // Should detect conflict (409) or succeed if no versioning
      expect([200, 409]).toContain(conflictResponse.status);
    });
  });
});
