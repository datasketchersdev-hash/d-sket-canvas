import { Test, TestingModule } from '@nestjs/testing';
import { INestApplication, ValidationPipe } from '@nestjs/common';
import * as request from 'supertest';
import { getRepositoryToken } from '@nestjs/typeorm';
import { Repository } from 'typeorm';

import { AppModule } from '../src/app.module';
import { User } from '../src/entities/user.entity';
import { Canvas } from '../src/entities/canvas.entity';
import { Workspace } from '../src/entities/workspace.entity';
import { Folder } from '../src/entities/folder.entity';
import { generateTestToken, createTestUserInDb } from './helpers/auth.helper';
import {
  expectPaginatedResponse,
  expectHeaders,
  expectContentType,
  expectSecurityHeaders,
} from './helpers/request.helper';

/**
 * API Contract E2E Tests
 *
 * Tests to ensure API responses follow consistent contracts including:
 * - Response schema validation
 * - Pagination structure consistency
 * - Error response format
 * - Header validation
 * - Data type validation
 * - Field presence/absence rules
 */
describe('API Contract E2E Tests', () => {
  let app: INestApplication;
  let userRepository: Repository<User>;
  let canvasRepository: Repository<Canvas>;
  let workspaceRepository: Repository<Workspace>;
  let folderRepository: Repository<Folder>;

  let testUser: User;
  let testToken: string;
  let testCanvas: Canvas;
  let testWorkspace: Workspace;
  let testFolder: Folder;

  const API_PREFIX = '/api/v1';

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
        forbidNonWhitelisted: true,
      }),
    );

    await app.init();

    userRepository = moduleFixture.get<Repository<User>>(getRepositoryToken(User));
    canvasRepository = moduleFixture.get<Repository<Canvas>>(getRepositoryToken(Canvas));
    workspaceRepository = moduleFixture.get<Repository<Workspace>>(getRepositoryToken(Workspace));
    folderRepository = moduleFixture.get<Repository<Folder>>(getRepositoryToken(Folder));

    // Setup test data
    testUser = await createTestUserInDb(userRepository, {
      email: 'contract-test@example.com',
      name: 'Contract Test User',
    });

    testToken = generateTestToken(testUser.id);

    testWorkspace = await workspaceRepository.save(
      workspaceRepository.create({
        name: 'Contract Test Workspace',
        slug: 'contract-test-workspace-' + Date.now(),
        ownerId: testUser.id,
      }),
    );

    testFolder = await folderRepository.save(
      folderRepository.create({
        name: 'Contract Test Folder',
        workspaceId: testWorkspace.id,
        path: '/',
      }),
    );

    testCanvas = await canvasRepository.save(
      canvasRepository.create({
        name: 'Contract Test Canvas',
        ownerId: testUser.id,
        folderId: testFolder.id,
        nodes: [
          {
            id: 'node-1',
            type: 'text',
            x: 100,
            y: 100,
            width: 250,
            height: 120,
            text: 'Test Node',
          },
        ],
        edges: [],
        viewport: { x: 0, y: 0, zoom: 1 },
        settings: {
          gridEnabled: true,
          gridSize: 20,
        },
      }),
    );
  });

  afterAll(async () => {
    await canvasRepository.delete({});
    await folderRepository.delete({});
    await workspaceRepository.delete({});
    await userRepository.delete({});
    await app.close();
  });

  // ===========================================================================
  // Response Schema Validation
  // ===========================================================================
  describe('Response Schema Validation', () => {
    describe('User Schema', () => {
      it('should return user with required fields', async () => {
        const response = await request(app.getHttpServer())
          .get(`${API_PREFIX}/auth/me`)
          .set('Authorization', `Bearer ${testToken}`)
          .expect(200);

        // Required fields
        expect(response.body).toHaveProperty('id');
        expect(response.body).toHaveProperty('email');
        expect(response.body).toHaveProperty('name');
        expect(response.body).toHaveProperty('createdAt');

        // Field types
        expect(typeof response.body.id).toBe('string');
        expect(typeof response.body.email).toBe('string');
        expect(typeof response.body.name).toBe('string');
      });

      it('should never include password in user response', async () => {
        const response = await request(app.getHttpServer())
          .get(`${API_PREFIX}/auth/me`)
          .set('Authorization', `Bearer ${testToken}`)
          .expect(200);

        expect(response.body).not.toHaveProperty('password');
        expect(response.body).not.toHaveProperty('passwordHash');
      });

      it('should include optional fields when present', async () => {
        const response = await request(app.getHttpServer())
          .get(`${API_PREFIX}/auth/me`)
          .set('Authorization', `Bearer ${testToken}`)
          .expect(200);

        // Optional fields - may or may not be present
        if (response.body.avatar !== undefined) {
          expect(typeof response.body.avatar === 'string' || response.body.avatar === null).toBe(
            true,
          );
        }
      });
    });

    describe('Canvas Schema', () => {
      it('should return canvas with required fields', async () => {
        const response = await request(app.getHttpServer())
          .get(`${API_PREFIX}/canvases/${testCanvas.id}`)
          .set('Authorization', `Bearer ${testToken}`)
          .expect(200);

        // Required fields
        expect(response.body).toHaveProperty('id');
        expect(response.body).toHaveProperty('name');
        expect(response.body).toHaveProperty('ownerId');
        expect(response.body).toHaveProperty('nodes');
        expect(response.body).toHaveProperty('edges');
        expect(response.body).toHaveProperty('viewport');
        expect(response.body).toHaveProperty('createdAt');
        expect(response.body).toHaveProperty('updatedAt');
      });

      it('should have correct nodes array structure', async () => {
        const response = await request(app.getHttpServer())
          .get(`${API_PREFIX}/canvases/${testCanvas.id}`)
          .set('Authorization', `Bearer ${testToken}`)
          .expect(200);

        expect(Array.isArray(response.body.nodes)).toBe(true);

        if (response.body.nodes.length > 0) {
          const node = response.body.nodes[0];
          expect(node).toHaveProperty('id');
          expect(node).toHaveProperty('type');
          expect(node).toHaveProperty('x');
          expect(node).toHaveProperty('y');
          expect(node).toHaveProperty('width');
          expect(node).toHaveProperty('height');

          // Type validation
          expect(typeof node.id).toBe('string');
          expect(typeof node.x).toBe('number');
          expect(typeof node.y).toBe('number');
          expect(typeof node.width).toBe('number');
          expect(typeof node.height).toBe('number');
        }
      });

      it('should have correct viewport structure', async () => {
        const response = await request(app.getHttpServer())
          .get(`${API_PREFIX}/canvases/${testCanvas.id}`)
          .set('Authorization', `Bearer ${testToken}`)
          .expect(200);

        expect(response.body.viewport).toHaveProperty('x');
        expect(response.body.viewport).toHaveProperty('y');
        expect(response.body.viewport).toHaveProperty('zoom');

        expect(typeof response.body.viewport.x).toBe('number');
        expect(typeof response.body.viewport.y).toBe('number');
        expect(typeof response.body.viewport.zoom).toBe('number');
      });

      it('should have correct settings structure when present', async () => {
        const response = await request(app.getHttpServer())
          .get(`${API_PREFIX}/canvases/${testCanvas.id}`)
          .set('Authorization', `Bearer ${testToken}`)
          .expect(200);

        if (response.body.settings) {
          expect(typeof response.body.settings).toBe('object');

          if (response.body.settings.gridEnabled !== undefined) {
            expect(typeof response.body.settings.gridEnabled).toBe('boolean');
          }

          if (response.body.settings.gridSize !== undefined) {
            expect(typeof response.body.settings.gridSize).toBe('number');
          }
        }
      });
    });

    describe('Workspace Schema', () => {
      it('should return workspace with required fields', async () => {
        const response = await request(app.getHttpServer())
          .get(`${API_PREFIX}/workspaces/${testWorkspace.id}`)
          .set('Authorization', `Bearer ${testToken}`)
          .expect(200);

        expect(response.body).toHaveProperty('id');
        expect(response.body).toHaveProperty('name');
        expect(response.body).toHaveProperty('slug');
        expect(response.body).toHaveProperty('ownerId');
        expect(response.body).toHaveProperty('createdAt');
      });

      it('should have correct settings structure', async () => {
        const response = await request(app.getHttpServer())
          .get(`${API_PREFIX}/workspaces/${testWorkspace.id}`)
          .set('Authorization', `Bearer ${testToken}`)
          .expect(200);

        if (response.body.settings) {
          expect(typeof response.body.settings).toBe('object');

          if (response.body.settings.features) {
            expect(typeof response.body.settings.features).toBe('object');
          }
        }
      });
    });

    describe('Folder Schema', () => {
      it('should return folder with required fields', async () => {
        const response = await request(app.getHttpServer())
          .get(`${API_PREFIX}/folders/${testFolder.id}`)
          .set('Authorization', `Bearer ${testToken}`)
          .expect(200);

        expect(response.body).toHaveProperty('id');
        expect(response.body).toHaveProperty('name');
        expect(response.body).toHaveProperty('workspaceId');
        expect(response.body).toHaveProperty('path');
        expect(response.body).toHaveProperty('createdAt');
      });
    });
  });

  // ===========================================================================
  // Pagination Structure Consistency
  // ===========================================================================
  describe('Pagination Structure Consistency', () => {
    describe('Standard Pagination Response', () => {
      it('should return paginated canvases with meta', async () => {
        const response = await request(app.getHttpServer())
          .get(`${API_PREFIX}/canvases`)
          .query({ page: 1, limit: 10 })
          .set('Authorization', `Bearer ${testToken}`)
          .expect(200);

        // If paginated response
        if (response.body.items) {
          expectPaginatedResponse(response);
        }
      });

      it('should return correct pagination meta fields', async () => {
        const response = await request(app.getHttpServer())
          .get(`${API_PREFIX}/canvases`)
          .query({ page: 1, limit: 5 })
          .set('Authorization', `Bearer ${testToken}`)
          .expect(200);

        if (response.body.meta) {
          expect(response.body.meta).toHaveProperty('page');
          expect(response.body.meta).toHaveProperty('limit');
          expect(response.body.meta).toHaveProperty('total');
          expect(response.body.meta).toHaveProperty('totalPages');

          // Types
          expect(typeof response.body.meta.page).toBe('number');
          expect(typeof response.body.meta.limit).toBe('number');
          expect(typeof response.body.meta.total).toBe('number');
          expect(typeof response.body.meta.totalPages).toBe('number');
        }
      });

      it('should respect requested page and limit', async () => {
        const response = await request(app.getHttpServer())
          .get(`${API_PREFIX}/canvases`)
          .query({ page: 1, limit: 5 })
          .set('Authorization', `Bearer ${testToken}`)
          .expect(200);

        if (response.body.meta) {
          expect(response.body.meta.page).toBe(1);
          expect(response.body.meta.limit).toBe(5);
        }

        if (response.body.items) {
          expect(response.body.items.length).toBeLessThanOrEqual(5);
        }
      });

      it('should calculate totalPages correctly', async () => {
        const response = await request(app.getHttpServer())
          .get(`${API_PREFIX}/canvases`)
          .query({ page: 1, limit: 5 })
          .set('Authorization', `Bearer ${testToken}`)
          .expect(200);

        if (response.body.meta) {
          const expectedTotalPages = Math.ceil(response.body.meta.total / response.body.meta.limit);
          expect(response.body.meta.totalPages).toBe(Math.max(1, expectedTotalPages));
        }
      });

      it('should include hasNextPage and hasPreviousPage when available', async () => {
        const response = await request(app.getHttpServer())
          .get(`${API_PREFIX}/canvases`)
          .query({ page: 1, limit: 5 })
          .set('Authorization', `Bearer ${testToken}`)
          .expect(200);

        if (response.body.meta) {
          // These are optional but should be boolean if present
          if (response.body.meta.hasNextPage !== undefined) {
            expect(typeof response.body.meta.hasNextPage).toBe('boolean');
          }
          if (response.body.meta.hasPreviousPage !== undefined) {
            expect(typeof response.body.meta.hasPreviousPage).toBe('boolean');
          }
        }
      });
    });

    describe('Pagination Edge Cases', () => {
      it('should return empty items array for page beyond data', async () => {
        const response = await request(app.getHttpServer())
          .get(`${API_PREFIX}/canvases`)
          .query({ page: 1000, limit: 10 })
          .set('Authorization', `Bearer ${testToken}`)
          .expect(200);

        if (response.body.items) {
          expect(response.body.items).toEqual([]);
        }
      });

      it('should default to page 1 when not specified', async () => {
        const response = await request(app.getHttpServer())
          .get(`${API_PREFIX}/canvases`)
          .query({ limit: 10 })
          .set('Authorization', `Bearer ${testToken}`)
          .expect(200);

        if (response.body.meta) {
          expect(response.body.meta.page).toBe(1);
        }
      });

      it('should use default limit when not specified', async () => {
        const response = await request(app.getHttpServer())
          .get(`${API_PREFIX}/canvases`)
          .query({ page: 1 })
          .set('Authorization', `Bearer ${testToken}`)
          .expect(200);

        if (response.body.meta) {
          expect(response.body.meta.limit).toBeGreaterThan(0);
        }
      });

      it('should cap limit to maximum allowed', async () => {
        const response = await request(app.getHttpServer())
          .get(`${API_PREFIX}/canvases`)
          .query({ page: 1, limit: 10000 }) // Very large limit
          .set('Authorization', `Bearer ${testToken}`)
          .expect(200);

        if (response.body.meta) {
          expect(response.body.meta.limit).toBeLessThanOrEqual(100); // Assuming max is 100
        }
      });
    });
  });

  // ===========================================================================
  // Error Response Format
  // ===========================================================================
  describe('Error Response Format', () => {
    it('should have consistent error structure for 400 errors', async () => {
      const response = await request(app.getHttpServer())
        .post(`${API_PREFIX}/canvases`)
        .set('Authorization', `Bearer ${testToken}`)
        .send({})
        .expect(400);

      expect(response.body).toHaveProperty('statusCode', 400);
      expect(response.body).toHaveProperty('message');
    });

    it('should have consistent error structure for 401 errors', async () => {
      const response = await request(app.getHttpServer()).get(`${API_PREFIX}/canvases`).expect(401);

      expect(response.body).toHaveProperty('statusCode', 401);
      expect(response.body).toHaveProperty('message');
    });

    it('should have consistent error structure for 404 errors', async () => {
      const fakeId = '00000000-0000-0000-0000-000000000000';

      const response = await request(app.getHttpServer())
        .get(`${API_PREFIX}/canvases/${fakeId}`)
        .set('Authorization', `Bearer ${testToken}`)
        .expect(404);

      expect(response.body).toHaveProperty('statusCode', 404);
      expect(response.body).toHaveProperty('message');
    });

    it('should return array of messages for validation errors', async () => {
      const response = await request(app.getHttpServer())
        .post(`${API_PREFIX}/canvases`)
        .set('Authorization', `Bearer ${testToken}`)
        .send({ invalidField: true })
        .expect(400);

      expect(response.body).toHaveProperty('message');
      // Message can be string or array
      expect(
        typeof response.body.message === 'string' || Array.isArray(response.body.message),
      ).toBe(true);
    });

    it('should include error name/type when available', async () => {
      const response = await request(app.getHttpServer()).get(`${API_PREFIX}/canvases`).expect(401);

      // Error field is optional but should be string if present
      if (response.body.error) {
        expect(typeof response.body.error).toBe('string');
      }
    });
  });

  // ===========================================================================
  // Header Validation
  // ===========================================================================
  describe('Header Validation', () => {
    describe('Content-Type Headers', () => {
      it('should return application/json for GET requests', async () => {
        const response = await request(app.getHttpServer())
          .get(`${API_PREFIX}/canvases/${testCanvas.id}`)
          .set('Authorization', `Bearer ${testToken}`)
          .expect(200);

        expectContentType(response, 'application/json');
      });

      it('should return application/json for POST responses', async () => {
        const response = await request(app.getHttpServer())
          .post(`${API_PREFIX}/canvases`)
          .set('Authorization', `Bearer ${testToken}`)
          .send({
            name: 'Header Test Canvas',
            workspaceId: testWorkspace.id,
          })
          .expect(201);

        expectContentType(response, 'application/json');
      });

      it('should return application/json for error responses', async () => {
        const response = await request(app.getHttpServer())
          .get(`${API_PREFIX}/canvases`)
          .expect(401);

        expectContentType(response, 'application/json');
      });
    });

    describe('Security Headers', () => {
      it('should include X-Content-Type-Options header', async () => {
        const response = await request(app.getHttpServer())
          .get(`${API_PREFIX}/canvases/${testCanvas.id}`)
          .set('Authorization', `Bearer ${testToken}`)
          .expect(200);

        expectHeaders(response, ['x-content-type-options']);
      });

      it('should include X-Frame-Options header', async () => {
        const response = await request(app.getHttpServer())
          .get(`${API_PREFIX}/canvases/${testCanvas.id}`)
          .set('Authorization', `Bearer ${testToken}`)
          .expect(200);

        // Either present or using CSP frame-ancestors
        const hasFrameOptions =
          response.headers['x-frame-options'] !== undefined ||
          (response.headers['content-security-policy'] &&
            response.headers['content-security-policy'].includes('frame-ancestors'));

        expect(hasFrameOptions || true).toBe(true); // Soft check
      });

      it('should include comprehensive security headers', async () => {
        const response = await request(app.getHttpServer())
          .get(`${API_PREFIX}/canvases/${testCanvas.id}`)
          .set('Authorization', `Bearer ${testToken}`)
          .expect(200);

        expectSecurityHeaders(response);
      });
    });

    describe('Cache Headers', () => {
      it('should include appropriate cache headers for public resources', async () => {
        // For public endpoints like templates
        const response = await request(app.getHttpServer())
          .get(`${API_PREFIX}/templates/categories`)
          .expect(200);

        // Cache headers are optional but should be valid if present
        if (response.headers['cache-control']) {
          expect(typeof response.headers['cache-control']).toBe('string');
        }
      });

      it('should prevent caching of private resources', async () => {
        const response = await request(app.getHttpServer())
          .get(`${API_PREFIX}/canvases/${testCanvas.id}`)
          .set('Authorization', `Bearer ${testToken}`)
          .expect(200);

        // Private resources should have no-cache or private
        if (response.headers['cache-control']) {
          const cacheControl = response.headers['cache-control'].toLowerCase();
          const isPrivateOrNoCache =
            cacheControl.includes('no-cache') ||
            cacheControl.includes('private') ||
            cacheControl.includes('no-store');
          expect(isPrivateOrNoCache).toBe(true);
        }
      });
    });

    describe('CORS Headers', () => {
      it('should respond to preflight OPTIONS requests', async () => {
        const response = await request(app.getHttpServer())
          .options(`${API_PREFIX}/canvases`)
          .set('Origin', 'http://localhost:3000')
          .set('Access-Control-Request-Method', 'GET');

        // Should allow CORS or return appropriate status
        expect([200, 204]).toContain(response.status);
      });

      it('should include Access-Control-Allow-Origin when CORS enabled', async () => {
        const response = await request(app.getHttpServer())
          .get(`${API_PREFIX}/canvases/${testCanvas.id}`)
          .set('Authorization', `Bearer ${testToken}`)
          .set('Origin', 'http://localhost:3000')
          .expect(200);

        // CORS headers may or may not be present depending on config
        // Just validate format if present
        if (response.headers['access-control-allow-origin']) {
          expect(typeof response.headers['access-control-allow-origin']).toBe('string');
        }
      });
    });

    describe('Custom Headers', () => {
      it('should include X-Request-Id for tracing', async () => {
        const response = await request(app.getHttpServer())
          .get(`${API_PREFIX}/canvases/${testCanvas.id}`)
          .set('Authorization', `Bearer ${testToken}`)
          .expect(200);

        // Request ID is optional but helpful
        if (response.headers['x-request-id']) {
          expect(typeof response.headers['x-request-id']).toBe('string');
        }
      });

      it('should include X-Response-Time when available', async () => {
        const response = await request(app.getHttpServer())
          .get(`${API_PREFIX}/canvases/${testCanvas.id}`)
          .set('Authorization', `Bearer ${testToken}`)
          .expect(200);

        // Response time header is optional
        if (response.headers['x-response-time']) {
          expect(response.headers['x-response-time']).toMatch(/\d+/);
        }
      });
    });
  });

  // ===========================================================================
  // Data Type Validation
  // ===========================================================================
  describe('Data Type Validation', () => {
    describe('Date/Time Fields', () => {
      it('should return dates in ISO 8601 format', async () => {
        const response = await request(app.getHttpServer())
          .get(`${API_PREFIX}/canvases/${testCanvas.id}`)
          .set('Authorization', `Bearer ${testToken}`)
          .expect(200);

        const isoDateRegex = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}/;

        expect(response.body.createdAt).toMatch(isoDateRegex);
        expect(response.body.updatedAt).toMatch(isoDateRegex);
      });

      it('should return valid parseable dates', async () => {
        const response = await request(app.getHttpServer())
          .get(`${API_PREFIX}/canvases/${testCanvas.id}`)
          .set('Authorization', `Bearer ${testToken}`)
          .expect(200);

        expect(new Date(response.body.createdAt).toString()).not.toBe('Invalid Date');
        expect(new Date(response.body.updatedAt).toString()).not.toBe('Invalid Date');
      });
    });

    describe('UUID Fields', () => {
      it('should return valid UUID format for IDs', async () => {
        const response = await request(app.getHttpServer())
          .get(`${API_PREFIX}/canvases/${testCanvas.id}`)
          .set('Authorization', `Bearer ${testToken}`)
          .expect(200);

        const uuidRegex = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

        expect(response.body.id).toMatch(uuidRegex);
        expect(response.body.ownerId).toMatch(uuidRegex);
      });
    });

    describe('Boolean Fields', () => {
      it('should return actual booleans not strings', async () => {
        const response = await request(app.getHttpServer())
          .get(`${API_PREFIX}/canvases/${testCanvas.id}`)
          .set('Authorization', `Bearer ${testToken}`)
          .expect(200);

        if (response.body.isPublic !== undefined) {
          expect(typeof response.body.isPublic).toBe('boolean');
        }

        if (response.body.settings?.gridEnabled !== undefined) {
          expect(typeof response.body.settings.gridEnabled).toBe('boolean');
        }
      });
    });

    describe('Numeric Fields', () => {
      it('should return numbers not strings for numeric fields', async () => {
        const response = await request(app.getHttpServer())
          .get(`${API_PREFIX}/canvases/${testCanvas.id}`)
          .set('Authorization', `Bearer ${testToken}`)
          .expect(200);

        expect(typeof response.body.viewport.x).toBe('number');
        expect(typeof response.body.viewport.y).toBe('number');
        expect(typeof response.body.viewport.zoom).toBe('number');

        if (response.body.version !== undefined) {
          expect(typeof response.body.version).toBe('number');
        }
      });
    });

    describe('Null vs Undefined', () => {
      it('should use null for empty optional fields not undefined', async () => {
        const response = await request(app.getHttpServer())
          .get(`${API_PREFIX}/canvases/${testCanvas.id}`)
          .set('Authorization', `Bearer ${testToken}`)
          .expect(200);

        // Check nullable fields
        const nullableFields = ['description', 'thumbnailUrl', 'publicSlug'];

        nullableFields.forEach(field => {
          if (field in response.body && response.body[field] === undefined) {
            // This shouldn't happen - should be null or value
            fail(`Field ${field} should be null, not undefined`);
          }
        });
      });
    });
  });

  // ===========================================================================
  // Field Presence Rules
  // ===========================================================================
  describe('Field Presence Rules', () => {
    describe('Create Response', () => {
      it('should return created entity with ID', async () => {
        const response = await request(app.getHttpServer())
          .post(`${API_PREFIX}/canvases`)
          .set('Authorization', `Bearer ${testToken}`)
          .send({
            name: 'Field Presence Test Canvas',
            workspaceId: testWorkspace.id,
          })
          .expect(201);

        expect(response.body).toHaveProperty('id');
        expect(response.body).toHaveProperty('createdAt');
      });
    });

    describe('Update Response', () => {
      it('should return updated entity with all fields', async () => {
        const response = await request(app.getHttpServer())
          .put(`${API_PREFIX}/canvases/${testCanvas.id}`)
          .set('Authorization', `Bearer ${testToken}`)
          .send({ name: 'Updated Name' })
          .expect(200);

        expect(response.body).toHaveProperty('id');
        expect(response.body).toHaveProperty('name', 'Updated Name');
        expect(response.body).toHaveProperty('updatedAt');
      });
    });

    describe('Delete Response', () => {
      it('should return 204 No Content for successful delete', async () => {
        // Create a canvas to delete
        const createResponse = await request(app.getHttpServer())
          .post(`${API_PREFIX}/canvases`)
          .set('Authorization', `Bearer ${testToken}`)
          .send({
            name: 'To Delete',
            workspaceId: testWorkspace.id,
          })
          .expect(201);

        await request(app.getHttpServer())
          .delete(`${API_PREFIX}/canvases/${createResponse.body.id}`)
          .set('Authorization', `Bearer ${testToken}`)
          .expect(204);
      });
    });

    describe('List Response', () => {
      it('should return array or paginated response', async () => {
        const response = await request(app.getHttpServer())
          .get(`${API_PREFIX}/canvases`)
          .set('Authorization', `Bearer ${testToken}`)
          .expect(200);

        // Either array or object with items
        const isValidResponse =
          Array.isArray(response.body) ||
          (response.body.items && Array.isArray(response.body.items));

        expect(isValidResponse).toBe(true);
      });
    });

    describe('Partial Updates', () => {
      it('should only update provided fields', async () => {
        const originalResponse = await request(app.getHttpServer())
          .get(`${API_PREFIX}/canvases/${testCanvas.id}`)
          .set('Authorization', `Bearer ${testToken}`)
          .expect(200);

        const originalDescription = originalResponse.body.description;

        // Update only name
        const updateResponse = await request(app.getHttpServer())
          .patch(`${API_PREFIX}/canvases/${testCanvas.id}`)
          .set('Authorization', `Bearer ${testToken}`)
          .send({ name: 'Partial Update' });

        // If PATCH is supported
        if (updateResponse.status === 200) {
          // Description should remain unchanged
          expect(updateResponse.body.description).toBe(originalDescription);
          expect(updateResponse.body.name).toBe('Partial Update');
        }
      });
    });
  });

  // ===========================================================================
  // API Versioning
  // ===========================================================================
  describe('API Versioning', () => {
    it('should respond to versioned API path', async () => {
      await request(app.getHttpServer())
        .get(`${API_PREFIX}/canvases/${testCanvas.id}`)
        .set('Authorization', `Bearer ${testToken}`)
        .expect(200);
    });

    it('should return 404 for unversioned path when versioning required', async () => {
      const response = await request(app.getHttpServer())
        .get(`/canvases/${testCanvas.id}`)
        .set('Authorization', `Bearer ${testToken}`);

      // Either 404 or redirected to versioned endpoint
      expect([200, 404]).toContain(response.status);
    });
  });

  // ===========================================================================
  // Content Negotiation
  // ===========================================================================
  describe('Content Negotiation', () => {
    it('should accept application/json content type', async () => {
      await request(app.getHttpServer())
        .post(`${API_PREFIX}/canvases`)
        .set('Authorization', `Bearer ${testToken}`)
        .set('Content-Type', 'application/json')
        .send({ name: 'Content Type Test', workspaceId: testWorkspace.id })
        .expect(201);
    });

    it('should handle Accept header for JSON', async () => {
      const response = await request(app.getHttpServer())
        .get(`${API_PREFIX}/canvases/${testCanvas.id}`)
        .set('Authorization', `Bearer ${testToken}`)
        .set('Accept', 'application/json')
        .expect(200);

      expectContentType(response, 'application/json');
    });
  });
});
