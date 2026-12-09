import { Test, TestingModule } from '@nestjs/testing';
import { INestApplication, ValidationPipe } from '@nestjs/common';
import * as request from 'supertest';
import { AppModule } from '../src/app.module';
import { getRepositoryToken } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Template } from '../src/entities/template.entity';
import { Canvas } from '../src/entities/canvas.entity';
import { User } from '../src/entities/user.entity';

/**
 * Template Module E2E Tests
 *
 * End-to-end tests for template functionality including:
 * - Create template from canvas
 * - List templates with filters
 * - Use template to create canvas
 * - Delete template
 */
describe('Template Module (e2e)', () => {
  let app: INestApplication;
  let templateRepository: Repository<Template>;
  let canvasRepository: Repository<Canvas>;
  let userRepository: Repository<User>;

  // Test data
  let testUser: User;
  let otherUser: User;
  let testCanvas: Canvas;
  let testTemplate: Template;
  let authToken: string;
  let otherAuthToken: string;

  const testUserData = {
    email: 'template-test@example.com',
    password: 'TestPassword123!',
    name: 'Template Test User',
  };

  const otherUserData = {
    email: 'template-other@example.com',
    password: 'OtherPassword123!',
    name: 'Other Template User',
  };

  const testCanvasData = {
    name: 'Template Source Canvas',
    description: 'A canvas to create template from',
    nodes: [
      {
        id: 'node-1',
        type: 'text',
        x: 100,
        y: 100,
        width: 250,
        height: 120,
        text: 'Template Node 1',
        color: '1',
      },
      {
        id: 'node-2',
        type: 'text',
        x: 400,
        y: 100,
        width: 250,
        height: 120,
        text: 'Template Node 2',
        color: '2',
      },
      {
        id: 'group-1',
        type: 'group',
        x: 50,
        y: 50,
        width: 650,
        height: 200,
        label: 'Container Group',
      },
    ],
    edges: [
      {
        id: 'edge-1',
        fromNode: 'node-1',
        toNode: 'node-2',
        toEnd: 'arrow',
      },
    ],
    settings: {
      gridEnabled: true,
      gridSize: 20,
      snapToGrid: true,
    },
  };

  beforeAll(async () => {
    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();
    app = moduleFixture.createNestApplication();
    app.setGlobalPrefix('api/v1');
    app.useGlobalPipes(
      new ValidationPipe({
        whitelist: true,
        transform: true,
      }),
    );

    await app.init();

    templateRepository = moduleFixture.get(getRepositoryToken(Template));
    canvasRepository = moduleFixture.get(getRepositoryToken(Canvas));
    userRepository = moduleFixture.get(getRepositoryToken(User));

    // Create test user and get auth token
    const registerResponse = await request(app.getHttpServer())
      .post('/api/v1/auth/register')
      .send(testUserData);

    testUser = registerResponse.body.user;
    authToken = registerResponse.body.tokens.accessToken;

    // Create other user for permission tests
    const otherRegisterResponse = await request(app.getHttpServer())
      .post('/api/v1/auth/register')
      .send(otherUserData);

    otherUser = otherRegisterResponse.body.user;
    otherAuthToken = otherRegisterResponse.body.tokens.accessToken;

    // Create test canvas
    const canvasResponse = await request(app.getHttpServer())
      .post('/api/v1/canvas')
      .set('Authorization', `Bearer ${authToken}`)
      .send(testCanvasData);

    testCanvas = canvasResponse.body;
  });

  afterAll(async () => {
    // Cleanup test data
    if (testTemplate) {
      await templateRepository.delete(testTemplate.id);
    }
    if (testCanvas) {
      await canvasRepository.delete(testCanvas.id);
    }
    if (testUser) {
      await userRepository.delete(testUser.id);
    }
    if (otherUser) {
      await userRepository.delete(otherUser.id);
    }
    await app.close();
  });

  // =============================================================================
  // Create Template from Canvas Tests
  // =============================================================================
  describe('Create from Canvas', () => {
    describe('POST /api/v1/templates', () => {
      it('should create template from existing canvas', async () => {
        const templateData = {
          name: 'My Template',
          description: 'A test template',
          sourceCanvasId: testCanvas.id,
          category: 'BUSINESS',
          visibility: 'PUBLIC',
          tags: ['test', 'business'],
        };

        const response = await request(app.getHttpServer())
          .post('/api/v1/templates')
          .set('Authorization', `Bearer ${authToken}`)
          .send(templateData)
          .expect(201);

        expect(response.body).toHaveProperty('id');
        expect(response.body.name).toBe('My Template');
        expect(response.body.nodes).toHaveLength(3);
        expect(response.body.edges).toHaveLength(1);
        expect(response.body.category).toBe('BUSINESS');
        expect(response.body.tags).toEqual(['test', 'business']);

        // Store for later tests
        testTemplate = response.body;
      });

      it('should copy all nodes from source canvas', async () => {
        const response = await request(app.getHttpServer())
          .post('/api/v1/templates')
          .set('Authorization', `Bearer ${authToken}`)
          .send({
            name: 'Node Copy Test',
            sourceCanvasId: testCanvas.id,
          })
          .expect(201);

        expect(response.body.nodes).toHaveLength(testCanvas.nodes.length);

        // Cleanup
        await templateRepository.delete(response.body.id);
      });

      it('should copy canvas settings to template', async () => {
        const response = await request(app.getHttpServer())
          .post('/api/v1/templates')
          .set('Authorization', `Bearer ${authToken}`)
          .send({
            name: 'Settings Copy Test',
            sourceCanvasId: testCanvas.id,
          })
          .expect(201);

        expect(response.body.settings).toMatchObject({
          gridEnabled: true,
          gridSize: 20,
        });

        // Cleanup
        await templateRepository.delete(response.body.id);
      });

      it('should return 404 for non-existent source canvas', async () => {
        await request(app.getHttpServer())
          .post('/api/v1/templates')
          .set('Authorization', `Bearer ${authToken}`)
          .send({
            name: 'Invalid Source',
            sourceCanvasId: 'nonexistent-id',
          })
          .expect(404);
      });

      it('should return 403 for private canvas not owned by user', async () => {
        // Create private canvas for test user
        const privateCanvas = await request(app.getHttpServer())
          .post('/api/v1/canvas')
          .set('Authorization', `Bearer ${authToken}`)
          .send({ name: 'Private Canvas', isPublic: false });

        // Try to create template as other user
        await request(app.getHttpServer())
          .post('/api/v1/templates')
          .set('Authorization', `Bearer ${otherAuthToken}`)
          .send({
            name: 'Unauthorized Template',
            sourceCanvasId: privateCanvas.body.id,
          })
          .expect(403);

        // Cleanup
        await canvasRepository.delete(privateCanvas.body.id);
      });

      it('should allow creating template from public canvas by any user', async () => {
        // Make test canvas public
        await request(app.getHttpServer())
          .patch(`/api/v1/canvas/${testCanvas.id}`)
          .set('Authorization', `Bearer ${authToken}`)
          .send({ isPublic: true });

        const response = await request(app.getHttpServer())
          .post('/api/v1/templates')
          .set('Authorization', `Bearer ${otherAuthToken}`)
          .send({
            name: 'Public Canvas Template',
            sourceCanvasId: testCanvas.id,
          })
          .expect(201);

        expect(response.body.creatorId).toBe(otherUser.id);

        // Cleanup
        await templateRepository.delete(response.body.id);
        await request(app.getHttpServer())
          .patch(`/api/v1/canvas/${testCanvas.id}`)
          .set('Authorization', `Bearer ${authToken}`)
          .send({ isPublic: false });
      });

      it('should return 400 for empty name', async () => {
        await request(app.getHttpServer())
          .post('/api/v1/templates')
          .set('Authorization', `Bearer ${authToken}`)
          .send({
            name: '',
            sourceCanvasId: testCanvas.id,
          })
          .expect(400);
      });

      it('should return 400 for invalid category', async () => {
        await request(app.getHttpServer())
          .post('/api/v1/templates')
          .set('Authorization', `Bearer ${authToken}`)
          .send({
            name: 'Invalid Category',
            sourceCanvasId: testCanvas.id,
            category: 'INVALID_CATEGORY',
          })
          .expect(400);
      });
    });

    describe('POST /api/v1/templates (without canvas)', () => {
      it('should create template directly with nodes and edges', async () => {
        const response = await request(app.getHttpServer())
          .post('/api/v1/templates')
          .set('Authorization', `Bearer ${authToken}`)
          .send({
            name: 'Direct Template',
            nodes: [{ id: 'n1', type: 'text', x: 0, y: 0, width: 100, height: 50, text: 'Direct' }],
            edges: [],
          })
          .expect(201);

        expect(response.body.nodes).toHaveLength(1);

        // Cleanup
        await templateRepository.delete(response.body.id);
      });
    });
  });

  // =============================================================================
  // List Templates with Filters Tests
  // =============================================================================
  describe('List with Filters', () => {
    let publicTemplate: Template;
    let businessTemplate: Template;
    let educationTemplate: Template;

    beforeAll(async () => {
      // Create test templates for filtering
      const templates = await Promise.all([
        request(app.getHttpServer())
          .post('/api/v1/templates')
          .set('Authorization', `Bearer ${authToken}`)
          .send({
            name: 'Public Business Template',
            category: 'BUSINESS',
            visibility: 'PUBLIC',
            nodes: [],
            edges: [],
            tags: ['business', 'workflow'],
          }),
        request(app.getHttpServer())
          .post('/api/v1/templates')
          .set('Authorization', `Bearer ${authToken}`)
          .send({
            name: 'Education Template',
            category: 'EDUCATION',
            visibility: 'PUBLIC',
            nodes: [],
            edges: [],
            tags: ['education', 'learning'],
          }),
      ]);

      publicTemplate = templates[0].body;
      businessTemplate = templates[0].body;
      educationTemplate = templates[1].body;
    });

    afterAll(async () => {
      // Cleanup templates
      await templateRepository.delete(businessTemplate.id);
      await templateRepository.delete(educationTemplate.id);
    });

    describe('GET /api/v1/templates', () => {
      it('should return list of templates', async () => {
        const response = await request(app.getHttpServer())
          .get('/api/v1/templates')
          .set('Authorization', `Bearer ${authToken}`)
          .expect(200);

        expect(response.body).toHaveProperty('items');
        expect(response.body).toHaveProperty('meta');
        expect(Array.isArray(response.body.items)).toBe(true);
      });

      it('should filter templates by category', async () => {
        const response = await request(app.getHttpServer())
          .get('/api/v1/templates')
          .query({ category: 'BUSINESS' })
          .set('Authorization', `Bearer ${authToken}`)
          .expect(200);

        response.body.items.forEach((template: any) => {
          expect(template.category).toBe('BUSINESS');
        });
      });

      it('should filter templates by multiple categories', async () => {
        const response = await request(app.getHttpServer())
          .get('/api/v1/templates')
          .query({ categories: ['BUSINESS', 'EDUCATION'] })
          .set('Authorization', `Bearer ${authToken}`)
          .expect(200);

        response.body.items.forEach((template: any) => {
          expect(['BUSINESS', 'EDUCATION']).toContain(template.category);
        });
      });

      it('should search templates by name', async () => {
        const response = await request(app.getHttpServer())
          .get('/api/v1/templates')
          .query({ search: 'Education' })
          .set('Authorization', `Bearer ${authToken}`)
          .expect(200);

        expect(response.body.items.length).toBeGreaterThan(0);
        expect(response.body.items.some((t: any) => t.name.includes('Education'))).toBe(true);
      });

      it('should search templates by tags', async () => {
        const response = await request(app.getHttpServer())
          .get('/api/v1/templates')
          .query({ search: 'workflow' })
          .set('Authorization', `Bearer ${authToken}`)
          .expect(200);

        expect(response.body.items.length).toBeGreaterThan(0);
      });

      it('should paginate results', async () => {
        const response = await request(app.getHttpServer())
          .get('/api/v1/templates')
          .query({ page: 1, limit: 1 })
          .set('Authorization', `Bearer ${authToken}`)
          .expect(200);

        expect(response.body.items.length).toBeLessThanOrEqual(1);
        expect(response.body.meta).toHaveProperty('page', 1);
        expect(response.body.meta).toHaveProperty('limit', 1);
        expect(response.body.meta).toHaveProperty('total');
        expect(response.body.meta).toHaveProperty('totalPages');
      });

      it('should sort by popularity', async () => {
        const response = await request(app.getHttpServer())
          .get('/api/v1/templates')
          .query({ sortBy: 'popularity' })
          .set('Authorization', `Bearer ${authToken}`)
          .expect(200);

        // Check that templates are sorted by usageCount descending
        for (let i = 1; i < response.body.items.length; i++) {
          expect(response.body.items[i - 1].usageCount).toBeGreaterThanOrEqual(
            response.body.items[i].usageCount,
          );
        }
      });

      it('should sort by newest', async () => {
        const response = await request(app.getHttpServer())
          .get('/api/v1/templates')
          .query({ sortBy: 'newest' })
          .set('Authorization', `Bearer ${authToken}`)
          .expect(200);

        // Check that templates are sorted by createdAt descending
        for (let i = 1; i < response.body.items.length; i++) {
          expect(new Date(response.body.items[i - 1].createdAt).getTime()).toBeGreaterThanOrEqual(
            new Date(response.body.items[i].createdAt).getTime(),
          );
        }
      });

      it('should sort by name alphabetically', async () => {
        const response = await request(app.getHttpServer())
          .get('/api/v1/templates')
          .query({ sortBy: 'name' })
          .set('Authorization', `Bearer ${authToken}`)
          .expect(200);

        for (let i = 1; i < response.body.items.length; i++) {
          expect(
            response.body.items[i - 1].name.localeCompare(response.body.items[i].name),
          ).toBeLessThanOrEqual(0);
        }
      });

      it('should only return public templates for unauthenticated user', async () => {
        const response = await request(app.getHttpServer()).get('/api/v1/templates').expect(200);

        response.body.items.forEach((template: any) => {
          expect(template.visibility).toBe('PUBLIC');
        });
      });
    });

    describe('GET /api/v1/templates/categories', () => {
      it('should return list of available categories', async () => {
        const response = await request(app.getHttpServer())
          .get('/api/v1/templates/categories')
          .expect(200);

        expect(Array.isArray(response.body)).toBe(true);
        expect(response.body).toContain('BUSINESS');
        expect(response.body).toContain('EDUCATION');
        expect(response.body).toContain('GENERAL');
      });
    });

    describe('GET /api/v1/templates/featured', () => {
      it('should return featured templates', async () => {
        const response = await request(app.getHttpServer())
          .get('/api/v1/templates/featured')
          .expect(200);

        expect(Array.isArray(response.body)).toBe(true);
      });
    });
  });

  // =============================================================================
  // Use Template Tests
  // =============================================================================
  describe('Use Template', () => {
    describe('POST /api/v1/templates/:id/use', () => {
      it('should create new canvas from template', async () => {
        const response = await request(app.getHttpServer())
          .post(`/api/v1/templates/${testTemplate.id}/use`)
          .set('Authorization', `Bearer ${authToken}`)
          .send({ name: 'Canvas from Template' })
          .expect(201);

        expect(response.body).toHaveProperty('id');
        expect(response.body.name).toBe('Canvas from Template');
        expect(response.body.nodes).toHaveLength(testTemplate.nodes.length);
        expect(response.body.edges).toHaveLength(testTemplate.edges.length);
        expect(response.body.ownerId).toBe(testUser.id);

        // Cleanup
        await canvasRepository.delete(response.body.id);
      });

      it('should copy all nodes from template to canvas', async () => {
        const response = await request(app.getHttpServer())
          .post(`/api/v1/templates/${testTemplate.id}/use`)
          .set('Authorization', `Bearer ${authToken}`)
          .send({ name: 'Node Copy Canvas' })
          .expect(201);

        expect(response.body.nodes).toEqual(
          expect.arrayContaining(
            testTemplate.nodes.map((n: any) =>
              expect.objectContaining({
                type: n.type,
                text: n.text,
              }),
            ),
          ),
        );

        // Cleanup
        await canvasRepository.delete(response.body.id);
      });

      it('should copy template settings to new canvas', async () => {
        const response = await request(app.getHttpServer())
          .post(`/api/v1/templates/${testTemplate.id}/use`)
          .set('Authorization', `Bearer ${authToken}`)
          .send({ name: 'Settings Canvas' })
          .expect(201);

        expect(response.body.settings).toBeDefined();

        // Cleanup
        await canvasRepository.delete(response.body.id);
      });

      it('should generate new IDs when regenerateIds is true', async () => {
        const response = await request(app.getHttpServer())
          .post(`/api/v1/templates/${testTemplate.id}/use`)
          .set('Authorization', `Bearer ${authToken}`)
          .send({ name: 'New IDs Canvas', regenerateIds: true })
          .expect(201);

        const templateNodeIds = testTemplate.nodes.map((n: any) => n.id);
        const canvasNodeIds = response.body.nodes.map((n: any) => n.id);

        canvasNodeIds.forEach((id: string) => {
          expect(templateNodeIds).not.toContain(id);
        });

        // Cleanup
        await canvasRepository.delete(response.body.id);
      });

      it('should increment template usage count', async () => {
        const beforeResponse = await request(app.getHttpServer())
          .get(`/api/v1/templates/${testTemplate.id}`)
          .set('Authorization', `Bearer ${authToken}`);

        const usageBefore = beforeResponse.body.usageCount;

        const useResponse = await request(app.getHttpServer())
          .post(`/api/v1/templates/${testTemplate.id}/use`)
          .set('Authorization', `Bearer ${authToken}`)
          .send({ name: 'Usage Count Test' })
          .expect(201);

        const afterResponse = await request(app.getHttpServer())
          .get(`/api/v1/templates/${testTemplate.id}`)
          .set('Authorization', `Bearer ${authToken}`);

        expect(afterResponse.body.usageCount).toBe(usageBefore + 1);

        // Cleanup
        await canvasRepository.delete(useResponse.body.id);
      });

      it('should return 404 for non-existent template', async () => {
        await request(app.getHttpServer())
          .post('/api/v1/templates/nonexistent-id/use')
          .set('Authorization', `Bearer ${authToken}`)
          .send({ name: 'Test' })
          .expect(404);
      });

      it('should return 403 for private template by non-owner', async () => {
        // Create private template
        const privateTemplate = await request(app.getHttpServer())
          .post('/api/v1/templates')
          .set('Authorization', `Bearer ${authToken}`)
          .send({
            name: 'Private Template',
            visibility: 'PRIVATE',
            nodes: [],
            edges: [],
          });

        await request(app.getHttpServer())
          .post(`/api/v1/templates/${privateTemplate.body.id}/use`)
          .set('Authorization', `Bearer ${otherAuthToken}`)
          .send({ name: 'Test' })
          .expect(403);

        // Cleanup
        await templateRepository.delete(privateTemplate.body.id);
      });

      it('should allow using public template by any user', async () => {
        const response = await request(app.getHttpServer())
          .post(`/api/v1/templates/${testTemplate.id}/use`)
          .set('Authorization', `Bearer ${otherAuthToken}`)
          .send({ name: 'Public Template Canvas' })
          .expect(201);

        expect(response.body.ownerId).toBe(otherUser.id);

        // Cleanup
        await canvasRepository.delete(response.body.id);
      });

      it('should return 401 without authentication', async () => {
        await request(app.getHttpServer())
          .post(`/api/v1/templates/${testTemplate.id}/use`)
          .send({ name: 'Test' })
          .expect(401);
      });
    });
  });

  // =============================================================================
  // Delete Template Tests
  // =============================================================================
  describe('Delete Template', () => {
    describe('DELETE /api/v1/templates/:id', () => {
      it('should delete template by owner', async () => {
        // Create template to delete
        const templateToDelete = await request(app.getHttpServer())
          .post('/api/v1/templates')
          .set('Authorization', `Bearer ${authToken}`)
          .send({
            name: 'Template to Delete',
            nodes: [],
            edges: [],
          });

        await request(app.getHttpServer())
          .delete(`/api/v1/templates/${templateToDelete.body.id}`)
          .set('Authorization', `Bearer ${authToken}`)
          .expect(204);

        // Verify deletion
        await request(app.getHttpServer())
          .get(`/api/v1/templates/${templateToDelete.body.id}`)
          .set('Authorization', `Bearer ${authToken}`)
          .expect(404);
      });

      it('should return 403 for non-owner', async () => {
        await request(app.getHttpServer())
          .delete(`/api/v1/templates/${testTemplate.id}`)
          .set('Authorization', `Bearer ${otherAuthToken}`)
          .expect(403);
      });

      it('should return 404 for non-existent template', async () => {
        await request(app.getHttpServer())
          .delete('/api/v1/templates/nonexistent-id')
          .set('Authorization', `Bearer ${authToken}`)
          .expect(404);
      });

      it('should return 401 without authentication', async () => {
        await request(app.getHttpServer())
          .delete(`/api/v1/templates/${testTemplate.id}`)
          .expect(401);
      });
    });
  });

  // =============================================================================
  // Update Template Tests
  // =============================================================================
  describe('Update Template', () => {
    describe('PATCH /api/v1/templates/:id', () => {
      it('should update template name', async () => {
        const response = await request(app.getHttpServer())
          .patch(`/api/v1/templates/${testTemplate.id}`)
          .set('Authorization', `Bearer ${authToken}`)
          .send({ name: 'Updated Template Name' })
          .expect(200);

        expect(response.body.name).toBe('Updated Template Name');

        // Restore original name
        await request(app.getHttpServer())
          .patch(`/api/v1/templates/${testTemplate.id}`)
          .set('Authorization', `Bearer ${authToken}`)
          .send({ name: 'My Template' });
      });

      it('should update template description', async () => {
        const response = await request(app.getHttpServer())
          .patch(`/api/v1/templates/${testTemplate.id}`)
          .set('Authorization', `Bearer ${authToken}`)
          .send({ description: 'Updated description' })
          .expect(200);

        expect(response.body.description).toBe('Updated description');
      });

      it('should update template tags', async () => {
        const response = await request(app.getHttpServer())
          .patch(`/api/v1/templates/${testTemplate.id}`)
          .set('Authorization', `Bearer ${authToken}`)
          .send({ tags: ['new', 'tags', 'here'] })
          .expect(200);

        expect(response.body.tags).toEqual(['new', 'tags', 'here']);
      });

      it('should update template category', async () => {
        const response = await request(app.getHttpServer())
          .patch(`/api/v1/templates/${testTemplate.id}`)
          .set('Authorization', `Bearer ${authToken}`)
          .send({ category: 'EDUCATION' })
          .expect(200);

        expect(response.body.category).toBe('EDUCATION');

        // Restore
        await request(app.getHttpServer())
          .patch(`/api/v1/templates/${testTemplate.id}`)
          .set('Authorization', `Bearer ${authToken}`)
          .send({ category: 'BUSINESS' });
      });

      it('should return 403 for non-owner', async () => {
        await request(app.getHttpServer())
          .patch(`/api/v1/templates/${testTemplate.id}`)
          .set('Authorization', `Bearer ${otherAuthToken}`)
          .send({ name: 'Hacked Name' })
          .expect(403);
      });

      it('should return 400 for invalid category', async () => {
        await request(app.getHttpServer())
          .patch(`/api/v1/templates/${testTemplate.id}`)
          .set('Authorization', `Bearer ${authToken}`)
          .send({ category: 'INVALID' })
          .expect(400);
      });
    });
  });

  // =============================================================================
  // Template Rating Tests
  // =============================================================================
  describe('Template Rating', () => {
    describe('POST /api/v1/templates/:id/rate', () => {
      it('should allow user to rate a template', async () => {
        const response = await request(app.getHttpServer())
          .post(`/api/v1/templates/${testTemplate.id}/rate`)
          .set('Authorization', `Bearer ${otherAuthToken}`)
          .send({ rating: 5 })
          .expect(200);

        expect(response.body.rating).toBeDefined();
        expect(response.body.ratingCount).toBeGreaterThan(0);
      });

      it('should update average rating', async () => {
        await request(app.getHttpServer())
          .post(`/api/v1/templates/${testTemplate.id}/rate`)
          .set('Authorization', `Bearer ${authToken}`)
          .send({ rating: 4 });

        const response = await request(app.getHttpServer())
          .get(`/api/v1/templates/${testTemplate.id}`)
          .set('Authorization', `Bearer ${authToken}`)
          .expect(200);

        expect(response.body.rating).toBeDefined();
        expect(response.body.ratingCount).toBeGreaterThan(0);
      });

      it('should return 400 for invalid rating', async () => {
        await request(app.getHttpServer())
          .post(`/api/v1/templates/${testTemplate.id}/rate`)
          .set('Authorization', `Bearer ${authToken}`)
          .send({ rating: 6 }) // Invalid, should be 1-5
          .expect(400);
      });

      it('should return 400 for rating below minimum', async () => {
        await request(app.getHttpServer())
          .post(`/api/v1/templates/${testTemplate.id}/rate`)
          .set('Authorization', `Bearer ${authToken}`)
          .send({ rating: 0 })
          .expect(400);
      });
    });
  });
});
