import { Test, TestingModule } from '@nestjs/testing';
import { INestApplication, ValidationPipe } from '@nestjs/common';
import * as request from 'supertest';
import { AppModule } from '../src/app.module';
import { getRepositoryToken } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Canvas } from '../src/entities/canvas.entity';
import { User } from '../src/entities/user.entity';

/**
 * Import Module E2E Tests
 *
 * End-to-end tests for the import functionality including:
 * - File upload and processing
 * - Format validation and detection
 * - Merge strategies (replace, merge, append)
 * - History tracking for imports
 */
describe('Import Module (e2e)', () => {
  let app: INestApplication;
  let canvasRepository: Repository<Canvas>;
  let userRepository: Repository<User>;

  // Test data
  let testUser: User;
  let testCanvas: Canvas;
  let authToken: string;

  const testUserData = {
    email: 'import-test@example.com',
    password: 'TestPassword123!',
    name: 'Import Test User',
  };

  // Valid JSON Canvas test data
  const validJsonCanvasData = {
    nodes: [
      {
        id: 'imported-node-1',
        type: 'text',
        x: 100,
        y: 100,
        width: 250,
        height: 120,
        text: 'Imported Node 1',
        color: '1',
      },
      {
        id: 'imported-node-2',
        type: 'text',
        x: 400,
        y: 100,
        width: 250,
        height: 120,
        text: 'Imported Node 2',
      },
    ],
    edges: [
      {
        id: 'imported-edge-1',
        fromNode: 'imported-node-1',
        toNode: 'imported-node-2',
        toEnd: 'arrow',
      },
    ],
  };

  // Excalidraw format test data
  const excalidrawData = {
    type: 'excalidraw',
    version: 2,
    source: 'https://excalidraw.com',
    elements: [
      {
        id: 'exc-rect-1',
        type: 'rectangle',
        x: 100,
        y: 100,
        width: 200,
        height: 100,
        strokeColor: '#000000',
        backgroundColor: '#ffffff',
      },
      {
        id: 'exc-text-1',
        type: 'text',
        x: 150,
        y: 130,
        text: 'Excalidraw Text',
        fontSize: 16,
      },
    ],
    appState: {
      viewBackgroundColor: '#ffffff',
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

    canvasRepository = moduleFixture.get(getRepositoryToken(Canvas));
    userRepository = moduleFixture.get(getRepositoryToken(User));

    // Create test user and get auth token
    const registerResponse = await request(app.getHttpServer())
      .post('/api/v1/auth/register')
      .send(testUserData);

    testUser = registerResponse.body.user;
    authToken = registerResponse.body.tokens.accessToken;

    // Create test canvas for merge tests
    const canvasResponse = await request(app.getHttpServer())
      .post('/api/v1/canvas')
      .set('Authorization', `Bearer ${authToken}`)
      .send({
        name: 'Import Test Canvas',
        nodes: [
          {
            id: 'existing-node-1',
            type: 'text',
            x: 0,
            y: 0,
            width: 200,
            height: 100,
            text: 'Existing Node',
          },
        ],
        edges: [],
      });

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
  // File Upload Tests
  // =============================================================================
  describe('File Upload', () => {
    describe('POST /api/v1/import/upload', () => {
      it('should upload and parse JSON Canvas file', async () => {
        const response = await request(app.getHttpServer())
          .post('/api/v1/import/upload')
          .set('Authorization', `Bearer ${authToken}`)
          .attach('file', Buffer.from(JSON.stringify(validJsonCanvasData)), {
            filename: 'test-canvas.canvas',
            contentType: 'application/json',
          })
          .expect(201);

        expect(response.body).toHaveProperty('id');
        expect(response.body.nodes).toHaveLength(2);
        expect(response.body.edges).toHaveLength(1);

        // Cleanup
        await canvasRepository.delete(response.body.id);
      });

      it('should upload JSON file with .json extension', async () => {
        const response = await request(app.getHttpServer())
          .post('/api/v1/import/upload')
          .set('Authorization', `Bearer ${authToken}`)
          .attach('file', Buffer.from(JSON.stringify(validJsonCanvasData)), {
            filename: 'test-canvas.json',
            contentType: 'application/json',
          })
          .expect(201);

        expect(response.body).toHaveProperty('id');

        // Cleanup
        await canvasRepository.delete(response.body.id);
      });

      it('should set canvas name from filename', async () => {
        const response = await request(app.getHttpServer())
          .post('/api/v1/import/upload')
          .set('Authorization', `Bearer ${authToken}`)
          .attach('file', Buffer.from(JSON.stringify(validJsonCanvasData)), {
            filename: 'my-custom-canvas.canvas',
            contentType: 'application/json',
          })
          .expect(201);

        expect(response.body.name).toBe('my-custom-canvas');

        // Cleanup
        await canvasRepository.delete(response.body.id);
      });

      it('should allow custom canvas name in request', async () => {
        const response = await request(app.getHttpServer())
          .post('/api/v1/import/upload')
          .set('Authorization', `Bearer ${authToken}`)
          .field('name', 'Custom Import Name')
          .attach('file', Buffer.from(JSON.stringify(validJsonCanvasData)), {
            filename: 'test.canvas',
            contentType: 'application/json',
          })
          .expect(201);

        expect(response.body.name).toBe('Custom Import Name');

        // Cleanup
        await canvasRepository.delete(response.body.id);
      });

      it('should return 400 for missing file', async () => {
        await request(app.getHttpServer())
          .post('/api/v1/import/upload')
          .set('Authorization', `Bearer ${authToken}`)
          .expect(400);
      });

      it('should return 401 without authentication', async () => {
        await request(app.getHttpServer())
          .post('/api/v1/import/upload')
          .attach('file', Buffer.from(JSON.stringify(validJsonCanvasData)), {
            filename: 'test.canvas',
            contentType: 'application/json',
          })
          .expect(401);
      });
    });
  });

  // =============================================================================
  // Format Validation Tests
  // =============================================================================
  describe('Format Validation', () => {
    describe('POST /api/v1/import/validate', () => {
      it('should validate valid JSON Canvas data', async () => {
        const response = await request(app.getHttpServer())
          .post('/api/v1/import/validate')
          .set('Authorization', `Bearer ${authToken}`)
          .send(validJsonCanvasData)
          .expect(200);

        expect(response.body.valid).toBe(true);
        expect(response.body.detectedFormat).toBe('jsoncanvas');
        expect(response.body.errors).toHaveLength(0);
      });

      it('should detect Excalidraw format', async () => {
        const response = await request(app.getHttpServer())
          .post('/api/v1/import/validate')
          .set('Authorization', `Bearer ${authToken}`)
          .send(excalidrawData)
          .expect(200);

        expect(response.body.detectedFormat).toBe('excalidraw');
      });

      it('should return validation errors for invalid data', async () => {
        const invalidData = {
          nodes: [{ id: 'invalid', type: 'unknown' }],
          edges: 'not-an-array',
        };

        const response = await request(app.getHttpServer())
          .post('/api/v1/import/validate')
          .set('Authorization', `Bearer ${authToken}`)
          .send(invalidData)
          .expect(200);

        expect(response.body.valid).toBe(false);
        expect(response.body.errors.length).toBeGreaterThan(0);
      });

      it('should detect unknown format', async () => {
        const unknownData = { foo: 'bar', baz: [1, 2, 3] };

        const response = await request(app.getHttpServer())
          .post('/api/v1/import/validate')
          .set('Authorization', `Bearer ${authToken}`)
          .send(unknownData)
          .expect(200);

        expect(response.body.detectedFormat).toBe('unknown');
      });

      it('should validate node required fields', async () => {
        const dataWithMissingFields = {
          nodes: [
            { id: 'node-1', type: 'text' }, // Missing x, y, width, height
          ],
          edges: [],
        };

        const response = await request(app.getHttpServer())
          .post('/api/v1/import/validate')
          .set('Authorization', `Bearer ${authToken}`)
          .send(dataWithMissingFields)
          .expect(200);

        expect(response.body.valid).toBe(false);
        expect(response.body.errors.some((e: string) => e.includes('x'))).toBe(true);
      });

      it('should validate edge references', async () => {
        const dataWithInvalidEdge = {
          nodes: validJsonCanvasData.nodes,
          edges: [{ id: 'edge-1', fromNode: 'nonexistent', toNode: 'also-nonexistent' }],
        };

        const response = await request(app.getHttpServer())
          .post('/api/v1/import/validate')
          .set('Authorization', `Bearer ${authToken}`)
          .send(dataWithInvalidEdge)
          .expect(200);

        expect(response.body.valid).toBe(false);
      });
    });

    describe('POST /api/v1/import/validate-file', () => {
      it('should validate uploaded file format', async () => {
        const response = await request(app.getHttpServer())
          .post('/api/v1/import/validate-file')
          .set('Authorization', `Bearer ${authToken}`)
          .attach('file', Buffer.from(JSON.stringify(validJsonCanvasData)), {
            filename: 'test.canvas',
            contentType: 'application/json',
          })
          .expect(200);

        expect(response.body.valid).toBe(true);
      });

      it('should reject binary files', async () => {
        const binaryBuffer = Buffer.from([0x00, 0x01, 0x02, 0x03, 0xff]);

        await request(app.getHttpServer())
          .post('/api/v1/import/validate-file')
          .set('Authorization', `Bearer ${authToken}`)
          .attach('file', binaryBuffer, {
            filename: 'invalid.bin',
            contentType: 'application/octet-stream',
          })
          .expect(400);
      });
    });
  });

  // =============================================================================
  // Merge Strategies Tests
  // =============================================================================
  describe('Merge Strategies', () => {
    describe('POST /api/v1/import/:canvasId', () => {
      describe('Replace Strategy', () => {
        it('should replace all existing content', async () => {
          // Create a fresh canvas for this test
          const freshCanvas = await request(app.getHttpServer())
            .post('/api/v1/canvas')
            .set('Authorization', `Bearer ${authToken}`)
            .send({
              name: 'Replace Test Canvas',
              nodes: [
                { id: 'old-1', type: 'text', x: 0, y: 0, width: 100, height: 50, text: 'Old' },
              ],
              edges: [],
            });

          const response = await request(app.getHttpServer())
            .post(`/api/v1/import/${freshCanvas.body.id}`)
            .set('Authorization', `Bearer ${authToken}`)
            .send({
              data: validJsonCanvasData,
              strategy: 'replace',
            })
            .expect(200);

          expect(response.body.nodes).toHaveLength(2);
          expect(response.body.nodes.find((n: any) => n.id === 'old-1')).toBeUndefined();

          // Cleanup
          await canvasRepository.delete(freshCanvas.body.id);
        });

        it('should increment version after replace', async () => {
          const freshCanvas = await request(app.getHttpServer())
            .post('/api/v1/canvas')
            .set('Authorization', `Bearer ${authToken}`)
            .send({ name: 'Version Test Canvas' });

          const response = await request(app.getHttpServer())
            .post(`/api/v1/import/${freshCanvas.body.id}`)
            .set('Authorization', `Bearer ${authToken}`)
            .send({
              data: validJsonCanvasData,
              strategy: 'replace',
            })
            .expect(200);

          expect(response.body.version).toBeGreaterThan(freshCanvas.body.version);

          // Cleanup
          await canvasRepository.delete(freshCanvas.body.id);
        });
      });

      describe('Merge Strategy', () => {
        it('should merge imported nodes with existing nodes', async () => {
          const response = await request(app.getHttpServer())
            .post(`/api/v1/import/${testCanvas.id}`)
            .set('Authorization', `Bearer ${authToken}`)
            .send({
              data: validJsonCanvasData,
              strategy: 'merge',
            })
            .expect(200);

          // Should have both existing and imported nodes
          expect(response.body.nodes.length).toBeGreaterThanOrEqual(3); // 1 existing + 2 imported
        });

        it('should update node with same ID', async () => {
          const canvasWithMatchingId = await request(app.getHttpServer())
            .post('/api/v1/canvas')
            .set('Authorization', `Bearer ${authToken}`)
            .send({
              name: 'Merge ID Test',
              nodes: [
                {
                  id: 'imported-node-1', // Same ID as in validJsonCanvasData
                  type: 'text',
                  x: 0,
                  y: 0,
                  width: 100,
                  height: 50,
                  text: 'Original Text',
                },
              ],
            });

          const response = await request(app.getHttpServer())
            .post(`/api/v1/import/${canvasWithMatchingId.body.id}`)
            .set('Authorization', `Bearer ${authToken}`)
            .send({
              data: validJsonCanvasData,
              strategy: 'merge',
            })
            .expect(200);

          const mergedNode = response.body.nodes.find((n: any) => n.id === 'imported-node-1');
          expect(mergedNode.text).toBe('Imported Node 1'); // Updated

          // Cleanup
          await canvasRepository.delete(canvasWithMatchingId.body.id);
        });
      });

      describe('Append Strategy', () => {
        it('should add imported content without modifying existing', async () => {
          const freshCanvas = await request(app.getHttpServer())
            .post('/api/v1/canvas')
            .set('Authorization', `Bearer ${authToken}`)
            .send({
              name: 'Append Test Canvas',
              nodes: [{ id: 'existing-1', type: 'text', x: 0, y: 0, width: 100, height: 50 }],
            });

          const response = await request(app.getHttpServer())
            .post(`/api/v1/import/${freshCanvas.body.id}`)
            .set('Authorization', `Bearer ${authToken}`)
            .send({
              data: validJsonCanvasData,
              strategy: 'append',
            })
            .expect(200);

          expect(response.body.nodes.length).toBe(3);
          expect(response.body.nodes[0].id).toBe('existing-1'); // Original preserved

          // Cleanup
          await canvasRepository.delete(freshCanvas.body.id);
        });

        it('should regenerate IDs to avoid conflicts', async () => {
          const canvasWithConflict = await request(app.getHttpServer())
            .post('/api/v1/canvas')
            .set('Authorization', `Bearer ${authToken}`)
            .send({
              name: 'Conflict Test',
              nodes: [{ id: 'imported-node-1', type: 'text', x: 0, y: 0, width: 100, height: 50 }],
            });

          const response = await request(app.getHttpServer())
            .post(`/api/v1/import/${canvasWithConflict.body.id}`)
            .set('Authorization', `Bearer ${authToken}`)
            .send({
              data: validJsonCanvasData,
              strategy: 'append',
            })
            .expect(200);

          const nodeIds = response.body.nodes.map((n: any) => n.id);
          const uniqueIds = new Set(nodeIds);
          expect(nodeIds.length).toBe(uniqueIds.size); // All IDs unique

          // Cleanup
          await canvasRepository.delete(canvasWithConflict.body.id);
        });

        it('should apply position offset to appended nodes', async () => {
          const freshCanvas = await request(app.getHttpServer())
            .post('/api/v1/canvas')
            .set('Authorization', `Bearer ${authToken}`)
            .send({ name: 'Offset Test' });

          const response = await request(app.getHttpServer())
            .post(`/api/v1/import/${freshCanvas.body.id}`)
            .set('Authorization', `Bearer ${authToken}`)
            .send({
              data: validJsonCanvasData,
              strategy: 'append',
              positionOffset: { x: 500, y: 300 },
            })
            .expect(200);

          const appendedNode = response.body.nodes.find((n: any) => n.text === 'Imported Node 1');
          expect(appendedNode.x).toBe(600); // 100 + 500
          expect(appendedNode.y).toBe(400); // 100 + 300

          // Cleanup
          await canvasRepository.delete(freshCanvas.body.id);
        });
      });
    });

    describe('Error Cases', () => {
      it('should return 404 for non-existent canvas', async () => {
        await request(app.getHttpServer())
          .post('/api/v1/import/nonexistent-id')
          .set('Authorization', `Bearer ${authToken}`)
          .send({
            data: validJsonCanvasData,
            strategy: 'merge',
          })
          .expect(404);
      });

      it('should return 403 for unauthorized canvas', async () => {
        // Create another user
        const otherUserResponse = await request(app.getHttpServer())
          .post('/api/v1/auth/register')
          .send({
            email: 'other-import@example.com',
            password: 'OtherPassword123!',
            name: 'Other User',
          });

        const otherToken = otherUserResponse.body.tokens.accessToken;

        await request(app.getHttpServer())
          .post(`/api/v1/import/${testCanvas.id}`)
          .set('Authorization', `Bearer ${otherToken}`)
          .send({
            data: validJsonCanvasData,
            strategy: 'merge',
          })
          .expect(403);

        // Cleanup
        await userRepository.delete(otherUserResponse.body.user.id);
      });

      it('should return 400 for invalid strategy', async () => {
        await request(app.getHttpServer())
          .post(`/api/v1/import/${testCanvas.id}`)
          .set('Authorization', `Bearer ${authToken}`)
          .send({
            data: validJsonCanvasData,
            strategy: 'invalid-strategy',
          })
          .expect(400);
      });
    });
  });

  // =============================================================================
  // History Tracking Tests
  // =============================================================================
  describe('History Tracking', () => {
    it('should create history entry for import', async () => {
      const freshCanvas = await request(app.getHttpServer())
        .post('/api/v1/canvas')
        .set('Authorization', `Bearer ${authToken}`)
        .send({ name: 'History Test Canvas' });

      await request(app.getHttpServer())
        .post(`/api/v1/import/${freshCanvas.body.id}`)
        .set('Authorization', `Bearer ${authToken}`)
        .send({
          data: validJsonCanvasData,
          strategy: 'replace',
        });

      // Check history
      const historyResponse = await request(app.getHttpServer())
        .get(`/api/v1/canvas/${freshCanvas.body.id}/history`)
        .set('Authorization', `Bearer ${authToken}`)
        .expect(200);

      expect(historyResponse.body.items.length).toBeGreaterThan(0);
      const importEntry = historyResponse.body.items.find((h: any) => h.action === 'import');
      expect(importEntry).toBeDefined();

      // Cleanup
      await canvasRepository.delete(freshCanvas.body.id);
    });

    it('should allow undo of import operation', async () => {
      const freshCanvas = await request(app.getHttpServer())
        .post('/api/v1/canvas')
        .set('Authorization', `Bearer ${authToken}`)
        .send({
          name: 'Undo Import Test',
          nodes: [{ id: 'original', type: 'text', x: 0, y: 0, width: 100, height: 50 }],
        });

      // Import
      await request(app.getHttpServer())
        .post(`/api/v1/import/${freshCanvas.body.id}`)
        .set('Authorization', `Bearer ${authToken}`)
        .send({
          data: validJsonCanvasData,
          strategy: 'replace',
        });

      // Undo
      const undoResponse = await request(app.getHttpServer())
        .post(`/api/v1/canvas/${freshCanvas.body.id}/undo`)
        .set('Authorization', `Bearer ${authToken}`)
        .expect(200);

      // Should be back to original state
      expect(undoResponse.body.nodes).toHaveLength(1);
      expect(undoResponse.body.nodes[0].id).toBe('original');

      // Cleanup
      await canvasRepository.delete(freshCanvas.body.id);
    });

    it('should record import source format in history', async () => {
      const freshCanvas = await request(app.getHttpServer())
        .post('/api/v1/canvas')
        .set('Authorization', `Bearer ${authToken}`)
        .send({ name: 'Format History Test' });

      await request(app.getHttpServer())
        .post(`/api/v1/import/${freshCanvas.body.id}`)
        .set('Authorization', `Bearer ${authToken}`)
        .send({
          data: validJsonCanvasData,
          strategy: 'replace',
        });

      const historyResponse = await request(app.getHttpServer())
        .get(`/api/v1/canvas/${freshCanvas.body.id}/history`)
        .set('Authorization', `Bearer ${authToken}`)
        .expect(200);

      const importEntry = historyResponse.body.items.find((h: any) => h.action === 'import');
      expect(importEntry.metadata.sourceFormat).toBe('jsoncanvas');

      // Cleanup
      await canvasRepository.delete(freshCanvas.body.id);
    });
  });

  // =============================================================================
  // Format Conversion Tests
  // =============================================================================
  describe('Format Conversion', () => {
    describe('POST /api/v1/import/convert/excalidraw', () => {
      it('should convert Excalidraw to JSON Canvas', async () => {
        const response = await request(app.getHttpServer())
          .post('/api/v1/import/convert/excalidraw')
          .set('Authorization', `Bearer ${authToken}`)
          .send(excalidrawData)
          .expect(200);

        expect(response.body).toHaveProperty('nodes');
        expect(response.body).toHaveProperty('edges');
        expect(response.body.nodes.length).toBeGreaterThan(0);
      });
    });

    describe('POST /api/v1/import/convert/drawio', () => {
      it('should convert Draw.io XML to JSON Canvas', async () => {
        const drawioXml = `<?xml version="1.0" encoding="UTF-8"?>
<mxfile>
  <diagram name="Page-1">
    <mxGraphModel>
      <root>
        <mxCell id="0"/>
        <mxCell id="1" parent="0"/>
        <mxCell id="2" value="Test" style="rounded=0;" vertex="1" parent="1">
          <mxGeometry x="100" y="100" width="120" height="60" as="geometry"/>
        </mxCell>
      </root>
    </mxGraphModel>
  </diagram>
</mxfile>`;

        const response = await request(app.getHttpServer())
          .post('/api/v1/import/convert/drawio')
          .set('Authorization', `Bearer ${authToken}`)
          .set('Content-Type', 'application/xml')
          .send(drawioXml)
          .expect(200);

        expect(response.body).toHaveProperty('nodes');
        expect(response.body.nodes.length).toBeGreaterThan(0);
      });

      it('should return 400 for invalid XML', async () => {
        await request(app.getHttpServer())
          .post('/api/v1/import/convert/drawio')
          .set('Authorization', `Bearer ${authToken}`)
          .set('Content-Type', 'application/xml')
          .send('<invalid xml<>')
          .expect(400);
      });
    });
  });
});
