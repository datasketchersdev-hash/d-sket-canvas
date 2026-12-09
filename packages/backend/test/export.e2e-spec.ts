import { Test, TestingModule } from '@nestjs/testing';
import { INestApplication, ValidationPipe } from '@nestjs/common';
import * as request from 'supertest';
import { AppModule } from '../src/app.module';
import { getRepositoryToken } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Canvas } from '../src/entities/canvas.entity';
import { User } from '../src/entities/user.entity';
import { ExportSettings } from '../src/entities/export-settings.entity';

/**
 * Export Module E2E Tests
 *
 * End-to-end tests for the export functionality including:
 * - Full export flow for each format (JSON, PNG, SVG, PDF)
 * - Export settings persistence
 * - File download behavior
 * - Error handling scenarios
 */
describe('Export Module (e2e)', () => {
  let app: INestApplication;
  let canvasRepository: Repository<Canvas>;
  let userRepository: Repository<User>;
  let exportSettingsRepository: Repository<ExportSettings>;

  // Test data
  let testUser: User;
  let testCanvas: Canvas;
  let authToken: string;

  const testUserData = {
    email: 'export-test@example.com',
    password: 'TestPassword123!',
    name: 'Export Test User',
  };

  const testCanvasData = {
    name: 'Export Test Canvas',
    description: 'A canvas for testing exports',
    nodes: [
      {
        id: 'node-1',
        type: 'text',
        x: 100,
        y: 100,
        width: 250,
        height: 120,
        text: 'Export Test Node',
        color: '1',
      },
      {
        id: 'node-2',
        type: 'text',
        x: 400,
        y: 100,
        width: 250,
        height: 120,
        text: 'Second Node',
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

    canvasRepository = moduleFixture.get(getRepositoryToken(Canvas));
    userRepository = moduleFixture.get(getRepositoryToken(User));
    exportSettingsRepository = moduleFixture.get(getRepositoryToken(ExportSettings));

    // Create test user and get auth token
    const registerResponse = await request(app.getHttpServer())
      .post('/api/v1/auth/register')
      .send(testUserData);

    testUser = registerResponse.body.user;
    authToken = registerResponse.body.tokens.accessToken;

    // Create test canvas
    const canvasResponse = await request(app.getHttpServer())
      .post('/api/v1/canvas')
      .set('Authorization', `Bearer ${authToken}`)
      .send(testCanvasData);

    testCanvas = canvasResponse.body;
  });

  afterAll(async () => {
    // Cleanup test data
    if (testCanvas) {
      await canvasRepository.delete(testCanvas.id);
    }
    if (testUser) {
      await userRepository.delete(testUser.id);
    }
    await app.close();
  });

  // =============================================================================
  // Export to JSON Tests
  // =============================================================================
  describe('Export to JSON', () => {
    describe('POST /api/v1/export/:canvasId/json', () => {
      it('should export canvas to JSON Canvas format', async () => {
        const response = await request(app.getHttpServer())
          .post(`/api/v1/export/${testCanvas.id}/json`)
          .set('Authorization', `Bearer ${authToken}`)
          .expect(200);

        expect(response.body).toHaveProperty('nodes');
        expect(response.body).toHaveProperty('edges');
        expect(response.body.nodes).toHaveLength(2);
        expect(response.body.edges).toHaveLength(1);
      });

      it('should include metadata when requested', async () => {
        const response = await request(app.getHttpServer())
          .post(`/api/v1/export/${testCanvas.id}/json`)
          .set('Authorization', `Bearer ${authToken}`)
          .send({ includeMetadata: true })
          .expect(200);

        expect(response.body).toHaveProperty('metadata');
        expect(response.body.metadata).toHaveProperty('name');
        expect(response.body.metadata).toHaveProperty('exportedAt');
      });

      it('should return JSON string when asString option is true', async () => {
        const response = await request(app.getHttpServer())
          .post(`/api/v1/export/${testCanvas.id}/json`)
          .set('Authorization', `Bearer ${authToken}`)
          .send({ asString: true, prettyPrint: true })
          .expect(200);

        expect(response.headers['content-type']).toContain('application/json');
      });

      it('should return 404 for non-existent canvas', async () => {
        await request(app.getHttpServer())
          .post('/api/v1/export/nonexistent-id/json')
          .set('Authorization', `Bearer ${authToken}`)
          .expect(404);
      });

      it('should return 401 without authentication', async () => {
        await request(app.getHttpServer()).post(`/api/v1/export/${testCanvas.id}/json`).expect(401);
      });

      it('should return 403 for unauthorized canvas access', async () => {
        // Create another user
        const otherUserResponse = await request(app.getHttpServer())
          .post('/api/v1/auth/register')
          .send({
            email: 'other-export@example.com',
            password: 'OtherPassword123!',
            name: 'Other User',
          });

        const otherToken = otherUserResponse.body.tokens.accessToken;

        // Create private canvas for test user
        const privateCanvas = await request(app.getHttpServer())
          .post('/api/v1/canvas')
          .set('Authorization', `Bearer ${authToken}`)
          .send({ name: 'Private Canvas', isPublic: false });

        await request(app.getHttpServer())
          .post(`/api/v1/export/${privateCanvas.body.id}/json`)
          .set('Authorization', `Bearer ${otherToken}`)
          .expect(403);

        // Cleanup
        await canvasRepository.delete(privateCanvas.body.id);
        await userRepository.delete(otherUserResponse.body.user.id);
      });
    });

    describe('GET /api/v1/export/:canvasId/json/download', () => {
      it('should download JSON file with correct headers', async () => {
        const response = await request(app.getHttpServer())
          .get(`/api/v1/export/${testCanvas.id}/json/download`)
          .set('Authorization', `Bearer ${authToken}`)
          .expect(200);

        expect(response.headers['content-type']).toContain('application/json');
        expect(response.headers['content-disposition']).toContain('attachment');
        expect(response.headers['content-disposition']).toContain('.json');
      });
    });
  });

  // =============================================================================
  // Export to PNG Tests
  // =============================================================================
  describe('Export to PNG', () => {
    describe('POST /api/v1/export/:canvasId/png', () => {
      it('should export canvas to PNG format', async () => {
        const response = await request(app.getHttpServer())
          .post(`/api/v1/export/${testCanvas.id}/png`)
          .set('Authorization', `Bearer ${authToken}`)
          .expect(200);

        expect(response.body).toHaveProperty('url');
        expect(response.body).toHaveProperty('width');
        expect(response.body).toHaveProperty('height');
      });

      it('should export PNG with custom dimensions', async () => {
        const response = await request(app.getHttpServer())
          .post(`/api/v1/export/${testCanvas.id}/png`)
          .set('Authorization', `Bearer ${authToken}`)
          .send({ width: 1920, height: 1080 })
          .expect(200);

        expect(response.body.width).toBe(1920);
        expect(response.body.height).toBe(1080);
      });

      it('should export PNG with scale factor', async () => {
        const response = await request(app.getHttpServer())
          .post(`/api/v1/export/${testCanvas.id}/png`)
          .set('Authorization', `Bearer ${authToken}`)
          .send({ scale: 2 })
          .expect(200);

        expect(response.body.scale).toBe(2);
      });

      it('should export PNG with transparent background', async () => {
        const response = await request(app.getHttpServer())
          .post(`/api/v1/export/${testCanvas.id}/png`)
          .set('Authorization', `Bearer ${authToken}`)
          .send({ transparent: true })
          .expect(200);

        expect(response.body.transparent).toBe(true);
      });

      it('should return 400 for invalid scale', async () => {
        await request(app.getHttpServer())
          .post(`/api/v1/export/${testCanvas.id}/png`)
          .set('Authorization', `Bearer ${authToken}`)
          .send({ scale: 10 }) // Exceeds max
          .expect(400);
      });

      it('should return 400 for invalid dimensions', async () => {
        await request(app.getHttpServer())
          .post(`/api/v1/export/${testCanvas.id}/png`)
          .set('Authorization', `Bearer ${authToken}`)
          .send({ width: -100, height: -100 })
          .expect(400);
      });
    });

    describe('GET /api/v1/export/:canvasId/png/download', () => {
      it('should download PNG file', async () => {
        const response = await request(app.getHttpServer())
          .get(`/api/v1/export/${testCanvas.id}/png/download`)
          .set('Authorization', `Bearer ${authToken}`)
          .expect(200);

        expect(response.headers['content-type']).toContain('image/png');
        expect(response.headers['content-disposition']).toContain('attachment');
      });
    });
  });

  // =============================================================================
  // Export to SVG Tests
  // =============================================================================
  describe('Export to SVG', () => {
    describe('POST /api/v1/export/:canvasId/svg', () => {
      it('should export canvas to SVG format', async () => {
        const response = await request(app.getHttpServer())
          .post(`/api/v1/export/${testCanvas.id}/svg`)
          .set('Authorization', `Bearer ${authToken}`)
          .expect(200);

        expect(response.body).toHaveProperty('content');
        expect(response.body.content).toContain('<svg');
        expect(response.body.content).toContain('</svg>');
      });

      it('should include styles when requested', async () => {
        const response = await request(app.getHttpServer())
          .post(`/api/v1/export/${testCanvas.id}/svg`)
          .set('Authorization', `Bearer ${authToken}`)
          .send({ includeStyles: true })
          .expect(200);

        expect(response.body.content).toContain('<style>');
      });

      it('should minify SVG when requested', async () => {
        const normalResponse = await request(app.getHttpServer())
          .post(`/api/v1/export/${testCanvas.id}/svg`)
          .set('Authorization', `Bearer ${authToken}`)
          .send({ minify: false });

        const minifiedResponse = await request(app.getHttpServer())
          .post(`/api/v1/export/${testCanvas.id}/svg`)
          .set('Authorization', `Bearer ${authToken}`)
          .send({ minify: true })
          .expect(200);

        expect(minifiedResponse.body.content.length).toBeLessThan(
          normalResponse.body.content.length,
        );
      });
    });

    describe('GET /api/v1/export/:canvasId/svg/download', () => {
      it('should download SVG file', async () => {
        const response = await request(app.getHttpServer())
          .get(`/api/v1/export/${testCanvas.id}/svg/download`)
          .set('Authorization', `Bearer ${authToken}`)
          .expect(200);

        expect(response.headers['content-type']).toContain('image/svg+xml');
        expect(response.headers['content-disposition']).toContain('attachment');
      });
    });
  });

  // =============================================================================
  // Export to PDF Tests
  // =============================================================================
  describe('Export to PDF', () => {
    describe('POST /api/v1/export/:canvasId/pdf', () => {
      it('should export canvas to PDF format', async () => {
        const response = await request(app.getHttpServer())
          .post(`/api/v1/export/${testCanvas.id}/pdf`)
          .set('Authorization', `Bearer ${authToken}`)
          .expect(200);

        expect(response.body).toHaveProperty('url');
        expect(response.body).toHaveProperty('pageSize');
      });

      it('should export PDF with A4 page size', async () => {
        const response = await request(app.getHttpServer())
          .post(`/api/v1/export/${testCanvas.id}/pdf`)
          .set('Authorization', `Bearer ${authToken}`)
          .send({ pageSize: 'A4' })
          .expect(200);

        expect(response.body.pageSize).toBe('A4');
      });

      it('should export PDF with landscape orientation', async () => {
        const response = await request(app.getHttpServer())
          .post(`/api/v1/export/${testCanvas.id}/pdf`)
          .set('Authorization', `Bearer ${authToken}`)
          .send({ orientation: 'landscape' })
          .expect(200);

        expect(response.body.orientation).toBe('landscape');
      });

      it('should export PDF with custom margins', async () => {
        const margins = { top: 30, right: 30, bottom: 30, left: 30 };
        const response = await request(app.getHttpServer())
          .post(`/api/v1/export/${testCanvas.id}/pdf`)
          .set('Authorization', `Bearer ${authToken}`)
          .send({ margins })
          .expect(200);

        expect(response.body.margins).toEqual(margins);
      });

      it('should return 400 for invalid page size', async () => {
        await request(app.getHttpServer())
          .post(`/api/v1/export/${testCanvas.id}/pdf`)
          .set('Authorization', `Bearer ${authToken}`)
          .send({ pageSize: 'InvalidSize' })
          .expect(400);
      });
    });

    describe('GET /api/v1/export/:canvasId/pdf/download', () => {
      it('should download PDF file', async () => {
        const response = await request(app.getHttpServer())
          .get(`/api/v1/export/${testCanvas.id}/pdf/download`)
          .set('Authorization', `Bearer ${authToken}`)
          .expect(200);

        expect(response.headers['content-type']).toContain('application/pdf');
        expect(response.headers['content-disposition']).toContain('attachment');
      });
    });
  });

  // =============================================================================
  // Export Settings Tests
  // =============================================================================
  describe('Export Settings', () => {
    describe('GET /api/v1/export/settings', () => {
      it('should return user export settings', async () => {
        const response = await request(app.getHttpServer())
          .get('/api/v1/export/settings')
          .set('Authorization', `Bearer ${authToken}`)
          .expect(200);

        expect(response.body).toHaveProperty('defaultFormat');
        expect(response.body).toHaveProperty('pngScale');
        expect(response.body).toHaveProperty('pdfPageSize');
      });

      it('should return default settings for new user', async () => {
        const response = await request(app.getHttpServer())
          .get('/api/v1/export/settings')
          .set('Authorization', `Bearer ${authToken}`)
          .expect(200);

        expect(response.body.defaultFormat).toBeDefined();
      });
    });

    describe('PUT /api/v1/export/settings', () => {
      it('should update export settings', async () => {
        const newSettings = {
          defaultFormat: 'png',
          pngScale: 3,
          pngTransparent: true,
        };

        const response = await request(app.getHttpServer())
          .put('/api/v1/export/settings')
          .set('Authorization', `Bearer ${authToken}`)
          .send(newSettings)
          .expect(200);

        expect(response.body.defaultFormat).toBe('png');
        expect(response.body.pngScale).toBe(3);
        expect(response.body.pngTransparent).toBe(true);
      });

      it('should persist settings across requests', async () => {
        await request(app.getHttpServer())
          .put('/api/v1/export/settings')
          .set('Authorization', `Bearer ${authToken}`)
          .send({ pdfPageSize: 'Letter' });

        const response = await request(app.getHttpServer())
          .get('/api/v1/export/settings')
          .set('Authorization', `Bearer ${authToken}`)
          .expect(200);

        expect(response.body.pdfPageSize).toBe('Letter');
      });

      it('should return 400 for invalid settings', async () => {
        await request(app.getHttpServer())
          .put('/api/v1/export/settings')
          .set('Authorization', `Bearer ${authToken}`)
          .send({ defaultFormat: 'invalid' })
          .expect(400);
      });
    });
  });

  // =============================================================================
  // Error Handling Tests
  // =============================================================================
  describe('Error Handling', () => {
    it('should handle network timeout gracefully', async () => {
      // This would require a mock/stub of the export service
      // to simulate timeout scenarios
    });

    it('should handle concurrent export requests', async () => {
      const requests = Array(5)
        .fill(null)
        .map(() =>
          request(app.getHttpServer())
            .post(`/api/v1/export/${testCanvas.id}/json`)
            .set('Authorization', `Bearer ${authToken}`),
        );

      const responses = await Promise.all(requests);

      responses.forEach(response => {
        expect(response.status).toBe(200);
      });
    });

    it('should return proper error for canvas with no nodes', async () => {
      // Create empty canvas
      const emptyCanvas = await request(app.getHttpServer())
        .post('/api/v1/canvas')
        .set('Authorization', `Bearer ${authToken}`)
        .send({ name: 'Empty Canvas' });

      // Export should still work with empty canvas
      const response = await request(app.getHttpServer())
        .post(`/api/v1/export/${emptyCanvas.body.id}/json`)
        .set('Authorization', `Bearer ${authToken}`)
        .expect(200);

      expect(response.body.nodes).toEqual([]);

      // Cleanup
      await canvasRepository.delete(emptyCanvas.body.id);
    });
  });
});
