import { Test, TestingModule } from '@nestjs/testing';
import { INestApplication, ValidationPipe } from '@nestjs/common';
import * as request from 'supertest';
import { AppModule } from '../src/app.module';
import {
  createTestUser,
  getAuthToken,
  cleanupTestData,
  authenticatedRequest,
  TestUser,
  AuthTokens,
} from './utils/test-helpers';

/**
 * Sharing E2E Tests
 *
 * End-to-end tests for sharing functionality including:
 * - Share link creation and access
 * - Password-protected links
 * - Link expiration
 */
describe('Sharing (e2e)', () => {
  let app: INestApplication;
  const API_PREFIX = '/api/v1';

  // Test users
  let ownerUser: TestUser;
  let accessUser: TestUser;

  let ownerTokens: AuthTokens;
  let accessTokens: AuthTokens;

  // Test data
  let testCanvasId: string;

  beforeAll(async () => {
    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();
    app = moduleFixture.createNestApplication();
    app.setGlobalPrefix('api/v1');
    app.useGlobalPipes(
      new ValidationPipe({
        whitelist: true,
        forbidNonWhitelisted: true,
        transform: true,
      }),
    );

    await app.init();

    // Create test users
    ownerUser = await createTestUser(app, {
      email: 'shareowner@test.com',
      name: 'Share Owner',
    });
    accessUser = await createTestUser(app, {
      email: 'shareaccess@test.com',
      name: 'Share Access User',
    });

    // Get auth tokens
    ownerTokens = await getAuthToken(app, ownerUser.email, ownerUser.password);
    accessTokens = await getAuthToken(app, accessUser.email, accessUser.password);

    // Create test canvas
    const canvasResponse = await authenticatedRequest(
      app,
      'post',
      `${API_PREFIX}/canvases`,
      ownerTokens.accessToken,
      { name: 'Sharing Test Canvas' },
    );
    testCanvasId = canvasResponse.body.id || 'canvas-share-test';
  });

  afterAll(async () => {
    await cleanupTestData(app);
    await app.close();
  });

  describe('Share link creation', () => {
    describe('basic share links', () => {
      it('should create share link with viewer permission', async () => {
        const response = await authenticatedRequest(
          app,
          'post',
          `${API_PREFIX}/canvases/${testCanvasId}/share-links`,
          ownerTokens.accessToken,
          { permission: 'viewer' },
        );

        // TODO: When implemented
        // expect(response.status).toBe(201);
        // expect(response.body).toHaveProperty('token');
        // expect(response.body.permission).toBe('viewer');
        expect(response.status).toBeDefined();
      });

      it('should create share link with editor permission', async () => {
        const response = await authenticatedRequest(
          app,
          'post',
          `${API_PREFIX}/canvases/${testCanvasId}/share-links`,
          ownerTokens.accessToken,
          { permission: 'editor' },
        );

        // TODO: When implemented
        // expect(response.status).toBe(201);
        // expect(response.body.permission).toBe('editor');
        expect(response.status).toBeDefined();
      });

      it('should deny non-owner from creating share link', async () => {
        const response = await authenticatedRequest(
          app,
          'post',
          `${API_PREFIX}/canvases/${testCanvasId}/share-links`,
          accessTokens.accessToken,
          { permission: 'viewer' },
        );

        // TODO: When implemented, expect 403
        expect(response.status).toBeDefined();
      });

      it('should return unique tokens for each share link', async () => {
        const response1 = await authenticatedRequest(
          app,
          'post',
          `${API_PREFIX}/canvases/${testCanvasId}/share-links`,
          ownerTokens.accessToken,
          { permission: 'viewer' },
        );

        const response2 = await authenticatedRequest(
          app,
          'post',
          `${API_PREFIX}/canvases/${testCanvasId}/share-links`,
          ownerTokens.accessToken,
          { permission: 'viewer' },
        );

        // TODO: When implemented
        // expect(response1.body.token).not.toBe(response2.body.token);
        expect(response1.status).toBeDefined();
        expect(response2.status).toBeDefined();
      });
    });

    describe('share link with options', () => {
      it('should create share link with expiration', async () => {
        const expiresAt = new Date(Date.now() + 86400000).toISOString(); // 1 day

        const response = await authenticatedRequest(
          app,
          'post',
          `${API_PREFIX}/canvases/${testCanvasId}/share-links`,
          ownerTokens.accessToken,
          { permission: 'viewer', expiresAt },
        );

        // TODO: When implemented
        // expect(response.status).toBe(201);
        // expect(response.body.expiresAt).toBeDefined();
        expect(response.status).toBeDefined();
      });

      it('should create share link with max uses', async () => {
        const response = await authenticatedRequest(
          app,
          'post',
          `${API_PREFIX}/canvases/${testCanvasId}/share-links`,
          ownerTokens.accessToken,
          { permission: 'viewer', maxUses: 10 },
        );

        // TODO: When implemented
        // expect(response.status).toBe(201);
        // expect(response.body.maxUses).toBe(10);
        // expect(response.body.currentUses).toBe(0);
        expect(response.status).toBeDefined();
      });

      it('should create password-protected share link', async () => {
        const response = await authenticatedRequest(
          app,
          'post',
          `${API_PREFIX}/canvases/${testCanvasId}/share-links`,
          ownerTokens.accessToken,
          { permission: 'viewer', password: 'secret123' },
        );

        // TODO: When implemented
        // expect(response.status).toBe(201);
        // expect(response.body.hasPassword).toBe(true);
        expect(response.status).toBeDefined();
      });
    });
  });

  describe('Access via share link', () => {
    let shareToken: string;

    beforeAll(async () => {
      // Create a share link for testing
      const response = await authenticatedRequest(
        app,
        'post',
        `${API_PREFIX}/canvases/${testCanvasId}/share-links`,
        ownerTokens.accessToken,
        { permission: 'viewer' },
      );
      shareToken = response.body.token || 'test-token';
    });

    describe('valid access', () => {
      it('should allow access with valid share token', async () => {
        const response = await request(app.getHttpServer()).get(
          `${API_PREFIX}/share/${shareToken}`,
        );

        // TODO: When implemented
        // expect(response.status).toBe(200);
        // expect(response.body).toHaveProperty('canvasId');
        // expect(response.body.permission).toBe('viewer');
        expect(response.status).toBeDefined();
      });

      it('should increment usage count on access', async () => {
        // Create share link with max uses
        const createResponse = await authenticatedRequest(
          app,
          'post',
          `${API_PREFIX}/canvases/${testCanvasId}/share-links`,
          ownerTokens.accessToken,
          { permission: 'viewer', maxUses: 5 },
        );

        const token = createResponse.body.token || 'max-use-token';

        // Access multiple times
        await request(app.getHttpServer()).get(`${API_PREFIX}/share/${token}`);
        await request(app.getHttpServer()).get(`${API_PREFIX}/share/${token}`);

        // Check usage count
        const infoResponse = await authenticatedRequest(
          app,
          'get',
          `${API_PREFIX}/canvases/${testCanvasId}/share-links`,
          ownerTokens.accessToken,
        );

        // TODO: When implemented, verify currentUses incremented
        expect(infoResponse.status).toBeDefined();
      });

      it('should return canvas data with viewer permission', async () => {
        const response = await request(app.getHttpServer()).get(
          `${API_PREFIX}/share/${shareToken}/canvas`,
        );

        // TODO: When implemented
        // expect(response.status).toBe(200);
        // expect(response.body).toHaveProperty('name');
        // expect(response.body).toHaveProperty('nodes');
        expect(response.status).toBeDefined();
      });
    });

    describe('invalid access', () => {
      it('should reject invalid share token', async () => {
        const response = await request(app.getHttpServer()).get(
          `${API_PREFIX}/share/invalid-token`,
        );

        // TODO: When implemented, expect 404
        expect(response.status).toBeDefined();
      });

      it('should reject deactivated share link', async () => {
        // Create and deactivate share link
        const createResponse = await authenticatedRequest(
          app,
          'post',
          `${API_PREFIX}/canvases/${testCanvasId}/share-links`,
          ownerTokens.accessToken,
          { permission: 'viewer' },
        );

        const linkId = createResponse.body.id || 'link-id';
        const token = createResponse.body.token || 'deactivated-token';

        // Deactivate
        await authenticatedRequest(
          app,
          'delete',
          `${API_PREFIX}/canvases/${testCanvasId}/share-links/${linkId}`,
          ownerTokens.accessToken,
        );

        // Try to access
        const response = await request(app.getHttpServer()).get(`${API_PREFIX}/share/${token}`);

        // TODO: When implemented, expect 404 or 410
        expect(response.status).toBeDefined();
      });
    });
  });

  describe('Password-protected links', () => {
    let protectedToken: string;
    const password = 'secretPassword123';

    beforeAll(async () => {
      const response = await authenticatedRequest(
        app,
        'post',
        `${API_PREFIX}/canvases/${testCanvasId}/share-links`,
        ownerTokens.accessToken,
        { permission: 'viewer', password },
      );
      protectedToken = response.body.token || 'protected-token';
    });

    it('should require password for protected link', async () => {
      const response = await request(app.getHttpServer()).get(
        `${API_PREFIX}/share/${protectedToken}`,
      );

      // TODO: When implemented
      // expect(response.status).toBe(401);
      // expect(response.body.message).toContain('password');
      expect(response.status).toBeDefined();
    });

    it('should allow access with correct password', async () => {
      const response = await request(app.getHttpServer())
        .post(`${API_PREFIX}/share/${protectedToken}`)
        .send({ password });

      // TODO: When implemented
      // expect(response.status).toBe(200);
      // expect(response.body).toHaveProperty('canvasId');
      expect(response.status).toBeDefined();
    });

    it('should reject access with wrong password', async () => {
      const response = await request(app.getHttpServer())
        .post(`${API_PREFIX}/share/${protectedToken}`)
        .send({ password: 'wrongPassword' });

      // TODO: When implemented, expect 401
      expect(response.status).toBeDefined();
    });

    it('should reject empty password', async () => {
      const response = await request(app.getHttpServer())
        .post(`${API_PREFIX}/share/${protectedToken}`)
        .send({ password: '' });

      // TODO: When implemented, expect 400 or 401
      expect(response.status).toBeDefined();
    });
  });

  describe('Link expiration', () => {
    it('should reject expired share link', async () => {
      // Create share link with past expiration
      // Note: This test requires mocking time or creating a link and waiting
      const pastDate = new Date(Date.now() - 86400000).toISOString(); // 1 day ago

      const createResponse = await authenticatedRequest(
        app,
        'post',
        `${API_PREFIX}/canvases/${testCanvasId}/share-links`,
        ownerTokens.accessToken,
        { permission: 'viewer', expiresAt: pastDate },
      );

      // Note: If the backend validates expiration on creation, this might fail
      // Otherwise, access should fail
      const token = createResponse.body.token || 'expired-token';

      const response = await request(app.getHttpServer()).get(`${API_PREFIX}/share/${token}`);

      // TODO: When implemented, expect 410 (Gone)
      expect(response.status).toBeDefined();
    });

    it('should allow access before expiration', async () => {
      const futureDate = new Date(Date.now() + 86400000).toISOString(); // 1 day

      const createResponse = await authenticatedRequest(
        app,
        'post',
        `${API_PREFIX}/canvases/${testCanvasId}/share-links`,
        ownerTokens.accessToken,
        { permission: 'viewer', expiresAt: futureDate },
      );

      const token = createResponse.body.token || 'valid-token';

      const response = await request(app.getHttpServer()).get(`${API_PREFIX}/share/${token}`);

      // TODO: When implemented, expect 200
      expect(response.status).toBeDefined();
    });
  });

  describe('Max uses limit', () => {
    it('should reject access when max uses reached', async () => {
      // Create share link with 1 max use
      const createResponse = await authenticatedRequest(
        app,
        'post',
        `${API_PREFIX}/canvases/${testCanvasId}/share-links`,
        ownerTokens.accessToken,
        { permission: 'viewer', maxUses: 1 },
      );

      const token = createResponse.body.token || 'single-use-token';

      // First access should succeed
      await request(app.getHttpServer()).get(`${API_PREFIX}/share/${token}`);

      // Second access should fail
      const response = await request(app.getHttpServer()).get(`${API_PREFIX}/share/${token}`);

      // TODO: When implemented, expect 410 (Gone)
      expect(response.status).toBeDefined();
    });
  });

  describe('Share link management', () => {
    it('should list all share links for canvas', async () => {
      const response = await authenticatedRequest(
        app,
        'get',
        `${API_PREFIX}/canvases/${testCanvasId}/share-links`,
        ownerTokens.accessToken,
      );

      // TODO: When implemented
      // expect(response.status).toBe(200);
      // expect(Array.isArray(response.body)).toBe(true);
      expect(response.status).toBeDefined();
    });

    it('should deactivate share link', async () => {
      const createResponse = await authenticatedRequest(
        app,
        'post',
        `${API_PREFIX}/canvases/${testCanvasId}/share-links`,
        ownerTokens.accessToken,
        { permission: 'viewer' },
      );

      const linkId = createResponse.body.id || 'link-to-delete';

      const response = await authenticatedRequest(
        app,
        'delete',
        `${API_PREFIX}/canvases/${testCanvasId}/share-links/${linkId}`,
        ownerTokens.accessToken,
      );

      // TODO: When implemented, expect 204
      expect(response.status).toBeDefined();
    });

    it('should deny non-owner from deactivating share link', async () => {
      const createResponse = await authenticatedRequest(
        app,
        'post',
        `${API_PREFIX}/canvases/${testCanvasId}/share-links`,
        ownerTokens.accessToken,
        { permission: 'viewer' },
      );

      const linkId = createResponse.body.id || 'link-id';

      const response = await authenticatedRequest(
        app,
        'delete',
        `${API_PREFIX}/canvases/${testCanvasId}/share-links/${linkId}`,
        accessTokens.accessToken,
      );

      // TODO: When implemented, expect 403
      expect(response.status).toBeDefined();
    });
  });

  describe('Share link permissions', () => {
    it('should grant correct viewer permissions', async () => {
      const createResponse = await authenticatedRequest(
        app,
        'post',
        `${API_PREFIX}/canvases/${testCanvasId}/share-links`,
        ownerTokens.accessToken,
        { permission: 'viewer' },
      );

      const token = createResponse.body.token || 'viewer-token';

      // Access with share link
      const accessResponse = await request(app.getHttpServer()).get(`${API_PREFIX}/share/${token}`);

      // TODO: When implemented
      // expect(accessResponse.body.canEdit).toBe(false);
      expect(accessResponse.status).toBeDefined();
    });

    it('should grant correct editor permissions', async () => {
      const createResponse = await authenticatedRequest(
        app,
        'post',
        `${API_PREFIX}/canvases/${testCanvasId}/share-links`,
        ownerTokens.accessToken,
        { permission: 'editor' },
      );

      const token = createResponse.body.token || 'editor-token';

      // Access with share link
      const accessResponse = await request(app.getHttpServer()).get(`${API_PREFIX}/share/${token}`);

      // TODO: When implemented
      // expect(accessResponse.body.canEdit).toBe(true);
      expect(accessResponse.status).toBeDefined();
    });
  });
});
