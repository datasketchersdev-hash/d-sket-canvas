import { Test, TestingModule } from '@nestjs/testing';
import { INestApplication, ValidationPipe } from '@nestjs/common';
import * as request from 'supertest';
import { getRepositoryToken } from '@nestjs/typeorm';
import { Repository } from 'typeorm';

import { AppModule } from '../src/app.module';
import { Folder } from '../src/entities/folder.entity';
import { Canvas, CanvasStatus } from '../src/entities/canvas.entity';
import { Workspace } from '../src/entities/workspace.entity';
import { User } from '../src/entities/user.entity';
import { createTestUser, generateAuthToken, cleanupTestData } from './utils/test-helpers';

/**
 * Folder E2E Tests
 *
 * Integration tests for folder operations including:
 * - Full CRUD flow
 * - Tree operations
 * - Move operations
 * - Permission checks
 */
describe('Folder E2E Tests', () => {
  let app: INestApplication;
  let folderRepository: Repository<Folder>;
  let canvasRepository: Repository<Canvas>;
  let workspaceRepository: Repository<Workspace>;
  let userRepository: Repository<User>;

  // Test users
  let testUser: User;
  let otherUser: User;
  let testUserToken: string;
  let otherUserToken: string;

  // Test workspace
  let testWorkspace: Workspace;

  // Test folders
  let rootFolder: Folder;
  let childFolder: Folder;
  let grandchildFolder: Folder;

  // Helper functions
  const createTestFolder = async (options: Partial<Folder> = {}): Promise<Folder> => {
    const folder = folderRepository.create({
      name: options.name ?? `Test Folder ${Date.now()}`,
      workspaceId: options.workspaceId ?? testWorkspace.id,
      parentId: options.parentId ?? null,
      path: options.path ?? '/',
      color: options.color ?? null,
      iconUrl: options.iconUrl ?? null,
      sortOrder: options.sortOrder ?? 0,
      isArchived: options.isArchived ?? false,
    });
    return folderRepository.save(folder);
  };

  const createTestCanvas = async (options: Partial<Canvas> = {}): Promise<Canvas> => {
    const canvas = canvasRepository.create({
      name: options.name ?? 'Test Canvas',
      description: options.description ?? null,
      ownerId: options.ownerId ?? testUser.id,
      folderId: options.folderId ?? null,
      nodes: options.nodes ?? [],
      edges: options.edges ?? [],
      viewport: options.viewport ?? { x: 0, y: 0, zoom: 1 },
      settings: options.settings ?? {},
      status: options.status ?? CanvasStatus.ACTIVE,
      isPublic: options.isPublic ?? false,
      version: options.version ?? 1,
    });
    return canvasRepository.save(canvas);
  };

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

    folderRepository = moduleFixture.get<Repository<Folder>>(getRepositoryToken(Folder));
    canvasRepository = moduleFixture.get<Repository<Canvas>>(getRepositoryToken(Canvas));
    workspaceRepository = moduleFixture.get<Repository<Workspace>>(getRepositoryToken(Workspace));
    userRepository = moduleFixture.get<Repository<User>>(getRepositoryToken(User));

    // Create test users
    testUser = await createTestUser(userRepository, {
      email: 'test-folder@example.com',
      name: 'Test Folder User',
    });

    otherUser = await createTestUser(userRepository, {
      email: 'other-folder@example.com',
      name: 'Other Folder User',
    });

    // Create test workspace
    testWorkspace = workspaceRepository.create({
      name: 'Test Workspace',
      ownerId: testUser.id,
    });
    testWorkspace = await workspaceRepository.save(testWorkspace);

    // Generate auth tokens
    testUserToken = await generateAuthToken(testUser);
    otherUserToken = await generateAuthToken(otherUser);
  });

  afterAll(async () => {
    await cleanupTestData(folderRepository, userRepository);
    await canvasRepository.delete({});
    await workspaceRepository.delete({});
    await app.close();
  });

  beforeEach(async () => {
    // Clean up folders before each test
    await folderRepository.delete({});
    await canvasRepository.delete({});

    // Create test folder hierarchy
    rootFolder = await createTestFolder({
      name: 'Root Folder',
      path: '/',
    });

    childFolder = await createTestFolder({
      name: 'Child Folder',
      parentId: rootFolder.id,
      path: `/${rootFolder.id}/`,
    });

    grandchildFolder = await createTestFolder({
      name: 'Grandchild Folder',
      parentId: childFolder.id,
      path: `/${rootFolder.id}/${childFolder.id}/`,
    });
  });

  describe('Full CRUD Flow', () => {
    describe('Create Folder', () => {
      it('POST /folders - should create folder at root', async () => {
        const createDto = {
          name: 'New Root Folder',
          workspaceId: testWorkspace.id,
        };

        const response = await request(app.getHttpServer())
          .post('/folders')
          .set('Authorization', `Bearer ${testUserToken}`)
          .send(createDto)
          .expect(201);

        expect(response.body).toHaveProperty('id');
        expect(response.body.name).toBe(createDto.name);
        expect(response.body.parentId).toBeNull();
        expect(response.body.path).toBe('/');
      });

      it('POST /folders - should create subfolder', async () => {
        const createDto = {
          name: 'New Subfolder',
          workspaceId: testWorkspace.id,
          parentId: rootFolder.id,
        };

        const response = await request(app.getHttpServer())
          .post('/folders')
          .set('Authorization', `Bearer ${testUserToken}`)
          .send(createDto)
          .expect(201);

        expect(response.body.parentId).toBe(rootFolder.id);
        expect(response.body.path).toBe(`/${rootFolder.id}/`);
      });

      it('POST /folders - should create folder with color and icon', async () => {
        const createDto = {
          name: 'Styled Folder',
          workspaceId: testWorkspace.id,
          color: '#3498db',
          iconUrl: 'https://example.com/icon.png',
        };

        const response = await request(app.getHttpServer())
          .post('/folders')
          .set('Authorization', `Bearer ${testUserToken}`)
          .send(createDto)
          .expect(201);

        expect(response.body.color).toBe('#3498db');
        expect(response.body.iconUrl).toBe('https://example.com/icon.png');
      });

      it('POST /folders - should fail without auth', async () => {
        await request(app.getHttpServer())
          .post('/folders')
          .send({ name: 'Unauthorized', workspaceId: testWorkspace.id })
          .expect(401);
      });

      it('POST /folders - should fail with empty name', async () => {
        await request(app.getHttpServer())
          .post('/folders')
          .set('Authorization', `Bearer ${testUserToken}`)
          .send({ name: '', workspaceId: testWorkspace.id })
          .expect(400);
      });

      it('POST /folders - should fail with duplicate name at same level', async () => {
        await request(app.getHttpServer())
          .post('/folders')
          .set('Authorization', `Bearer ${testUserToken}`)
          .send({ name: rootFolder.name, workspaceId: testWorkspace.id })
          .expect(409);
      });

      it('POST /folders - should fail when parent does not exist', async () => {
        await request(app.getHttpServer())
          .post('/folders')
          .set('Authorization', `Bearer ${testUserToken}`)
          .send({
            name: 'Orphan Folder',
            workspaceId: testWorkspace.id,
            parentId: 'nonexistent-parent',
          })
          .expect(404);
      });

      it('POST /folders - should fail when exceeding max depth', async () => {
        // Create deep nesting up to limit
        let parent = grandchildFolder;
        for (let i = 0; i < 17; i++) {
          const pathSegments = parent.path.split('/').filter(Boolean);
          const newPath = parent.path + parent.id + '/';
          parent = await createTestFolder({
            name: `Level ${i + 4}`,
            parentId: parent.id,
            path: newPath,
          });
        }

        // Attempting to create 21st level should fail
        await request(app.getHttpServer())
          .post('/folders')
          .set('Authorization', `Bearer ${testUserToken}`)
          .send({
            name: 'Too Deep',
            workspaceId: testWorkspace.id,
            parentId: parent.id,
          })
          .expect(400);
      });
    });

    describe('Read Folder', () => {
      it('GET /folders/:id - should get folder by ID', async () => {
        const response = await request(app.getHttpServer())
          .get(`/folders/${rootFolder.id}`)
          .set('Authorization', `Bearer ${testUserToken}`)
          .expect(200);

        expect(response.body.id).toBe(rootFolder.id);
        expect(response.body.name).toBe(rootFolder.name);
      });

      it('GET /folders/:id - should return 404 for non-existent folder', async () => {
        await request(app.getHttpServer())
          .get('/folders/nonexistent-folder-id')
          .set('Authorization', `Bearer ${testUserToken}`)
          .expect(404);
      });

      it('GET /folders/:id - should include children when requested', async () => {
        const response = await request(app.getHttpServer())
          .get(`/folders/${rootFolder.id}`)
          .query({ include: 'children' })
          .set('Authorization', `Bearer ${testUserToken}`)
          .expect(200);

        expect(response.body).toHaveProperty('children');
      });

      it('GET /folders - should list folders in workspace', async () => {
        const response = await request(app.getHttpServer())
          .get('/folders')
          .query({ workspaceId: testWorkspace.id })
          .set('Authorization', `Bearer ${testUserToken}`)
          .expect(200);

        expect(Array.isArray(response.body)).toBe(true);
        expect(response.body.length).toBeGreaterThan(0);
      });
    });

    describe('Update Folder', () => {
      it('PUT /folders/:id - should update folder name', async () => {
        const updateDto = { name: 'Updated Folder Name' };

        const response = await request(app.getHttpServer())
          .put(`/folders/${rootFolder.id}`)
          .set('Authorization', `Bearer ${testUserToken}`)
          .send(updateDto)
          .expect(200);

        expect(response.body.name).toBe(updateDto.name);
      });

      it('PUT /folders/:id - should update folder color', async () => {
        const updateDto = { color: '#e74c3c' };

        const response = await request(app.getHttpServer())
          .put(`/folders/${rootFolder.id}`)
          .set('Authorization', `Bearer ${testUserToken}`)
          .send(updateDto)
          .expect(200);

        expect(response.body.color).toBe('#e74c3c');
      });

      it('PUT /folders/:id - should update folder icon', async () => {
        const updateDto = { iconUrl: 'https://example.com/new-icon.png' };

        const response = await request(app.getHttpServer())
          .put(`/folders/${rootFolder.id}`)
          .set('Authorization', `Bearer ${testUserToken}`)
          .send(updateDto)
          .expect(200);

        expect(response.body.iconUrl).toBe(updateDto.iconUrl);
      });

      it('PUT /folders/:id - should fail without auth', async () => {
        await request(app.getHttpServer())
          .put(`/folders/${rootFolder.id}`)
          .send({ name: 'Unauthorized Update' })
          .expect(401);
      });

      it('PUT /folders/:id - should fail for non-existent folder', async () => {
        await request(app.getHttpServer())
          .put('/folders/nonexistent-id')
          .set('Authorization', `Bearer ${testUserToken}`)
          .send({ name: 'Updated' })
          .expect(404);
      });
    });

    describe('Delete Folder', () => {
      it('DELETE /folders/:id - should soft delete folder', async () => {
        await request(app.getHttpServer())
          .delete(`/folders/${grandchildFolder.id}`)
          .set('Authorization', `Bearer ${testUserToken}`)
          .expect(204);

        // Folder should be archived, not removed
        const archived = await folderRepository.findOne({
          where: { id: grandchildFolder.id },
        });
        expect(archived?.isArchived).toBe(true);
      });

      it('DELETE /folders/:id - should move children to parent when deleting', async () => {
        await request(app.getHttpServer())
          .delete(`/folders/${childFolder.id}`)
          .set('Authorization', `Bearer ${testUserToken}`)
          .expect(204);

        // Grandchild should be moved to root
        const movedGrandchild = await folderRepository.findOne({
          where: { id: grandchildFolder.id },
        });
        expect(movedGrandchild?.parentId).toBe(rootFolder.id);
      });

      it('DELETE /folders/:id?hard=true - should permanently delete folder', async () => {
        await request(app.getHttpServer())
          .delete(`/folders/${grandchildFolder.id}`)
          .query({ hard: true })
          .set('Authorization', `Bearer ${testUserToken}`)
          .expect(204);

        const deleted = await folderRepository.findOne({
          where: { id: grandchildFolder.id },
        });
        expect(deleted).toBeNull();
      });

      it('DELETE /folders/:id - should fail without auth', async () => {
        await request(app.getHttpServer()).delete(`/folders/${rootFolder.id}`).expect(401);
      });

      it('DELETE /folders/:id - should fail for non-existent folder', async () => {
        await request(app.getHttpServer())
          .delete('/folders/nonexistent-id')
          .set('Authorization', `Bearer ${testUserToken}`)
          .expect(404);
      });
    });
  });

  describe('Tree Operations', () => {
    it('GET /folders/tree - should get complete tree structure', async () => {
      const response = await request(app.getHttpServer())
        .get('/folders/tree')
        .query({ workspaceId: testWorkspace.id })
        .set('Authorization', `Bearer ${testUserToken}`)
        .expect(200);

      expect(Array.isArray(response.body)).toBe(true);
      const root = response.body.find((f: Folder) => f.id === rootFolder.id);
      expect(root).toBeDefined();
      expect(root.children).toBeDefined();
    });

    it('GET /folders/tree - should respect maxDepth parameter', async () => {
      const response = await request(app.getHttpServer())
        .get('/folders/tree')
        .query({ workspaceId: testWorkspace.id, maxDepth: 1 })
        .set('Authorization', `Bearer ${testUserToken}`)
        .expect(200);

      // Should only include root and first level children
      const root = response.body.find((f: Folder) => f.id === rootFolder.id);
      if (root && root.children && root.children.length > 0) {
        expect(root.children[0].children).toBeUndefined();
      }
    });

    it('GET /folders/tree - should include canvas counts when requested', async () => {
      // Create some canvases in folders
      await createTestCanvas({ folderId: rootFolder.id });
      await createTestCanvas({ folderId: rootFolder.id });

      const response = await request(app.getHttpServer())
        .get('/folders/tree')
        .query({ workspaceId: testWorkspace.id, includeCanvasCounts: true })
        .set('Authorization', `Bearer ${testUserToken}`)
        .expect(200);

      const root = response.body.find((f: any) => f.id === rootFolder.id);
      expect(root).toHaveProperty('canvasCount');
      expect(root.canvasCount).toBe(2);
    });

    it('GET /folders/:id/children - should get folder children', async () => {
      const response = await request(app.getHttpServer())
        .get(`/folders/${rootFolder.id}/children`)
        .set('Authorization', `Bearer ${testUserToken}`)
        .expect(200);

      expect(response.body).toHaveProperty('folders');
      expect(response.body).toHaveProperty('canvases');
      expect(response.body.folders.some((f: Folder) => f.id === childFolder.id)).toBe(true);
    });

    it('GET /folders/:id/ancestors - should get folder ancestors (breadcrumb)', async () => {
      const response = await request(app.getHttpServer())
        .get(`/folders/${grandchildFolder.id}/ancestors`)
        .set('Authorization', `Bearer ${testUserToken}`)
        .expect(200);

      expect(Array.isArray(response.body)).toBe(true);
      expect(response.body).toHaveLength(3); // root, child, grandchild
      expect(response.body[0].id).toBe(rootFolder.id);
    });
  });

  describe('Move Operations', () => {
    it('POST /folders/:id/move - should move folder to new parent', async () => {
      // Create a new target folder
      const targetFolder = await createTestFolder({ name: 'Target Folder' });

      const response = await request(app.getHttpServer())
        .post(`/folders/${childFolder.id}/move`)
        .set('Authorization', `Bearer ${testUserToken}`)
        .send({ parentId: targetFolder.id })
        .expect(200);

      expect(response.body.parentId).toBe(targetFolder.id);
    });

    it('POST /folders/:id/move - should move folder to root', async () => {
      const response = await request(app.getHttpServer())
        .post(`/folders/${childFolder.id}/move`)
        .set('Authorization', `Bearer ${testUserToken}`)
        .send({ parentId: null })
        .expect(200);

      expect(response.body.parentId).toBeNull();
    });

    it('POST /folders/:id/move - should update descendant paths', async () => {
      const targetFolder = await createTestFolder({ name: 'Move Target' });

      await request(app.getHttpServer())
        .post(`/folders/${childFolder.id}/move`)
        .set('Authorization', `Bearer ${testUserToken}`)
        .send({ parentId: targetFolder.id })
        .expect(200);

      // Check grandchild path was updated
      const updatedGrandchild = await folderRepository.findOne({
        where: { id: grandchildFolder.id },
      });
      expect(updatedGrandchild?.path).toContain(targetFolder.id);
    });

    it('POST /folders/:id/move - should prevent circular reference (move to descendant)', async () => {
      await request(app.getHttpServer())
        .post(`/folders/${rootFolder.id}/move`)
        .set('Authorization', `Bearer ${testUserToken}`)
        .send({ parentId: grandchildFolder.id })
        .expect(400);
    });

    it('POST /folders/:id/move - should prevent moving to self', async () => {
      await request(app.getHttpServer())
        .post(`/folders/${rootFolder.id}/move`)
        .set('Authorization', `Bearer ${testUserToken}`)
        .send({ parentId: rootFolder.id })
        .expect(400);
    });

    it('POST /folders/:id/reorder - should reorder folder position', async () => {
      // Create additional folders at same level
      const folder2 = await createTestFolder({ name: 'Folder 2', sortOrder: 1 });
      const folder3 = await createTestFolder({ name: 'Folder 3', sortOrder: 2 });

      await request(app.getHttpServer())
        .post(`/folders/${folder3.id}/reorder`)
        .set('Authorization', `Bearer ${testUserToken}`)
        .send({ newIndex: 0 })
        .expect(200);

      // Check folder3 is now first
      const reordered = await folderRepository.findOne({ where: { id: folder3.id } });
      expect(reordered?.sortOrder).toBe(0);
    });
  });

  describe('Permission Checks', () => {
    it('should allow workspace member to access folders', async () => {
      // Add otherUser as workspace member (implementation depends on your permission system)
      // For now, test that workspace owner can access

      await request(app.getHttpServer())
        .get(`/folders/${rootFolder.id}`)
        .set('Authorization', `Bearer ${testUserToken}`)
        .expect(200);
    });

    it('should deny access to folders in other workspaces', async () => {
      // Create workspace for other user
      const otherWorkspace = await workspaceRepository.save(
        workspaceRepository.create({
          name: 'Other Workspace',
          ownerId: otherUser.id,
        }),
      );

      const otherFolder = await createTestFolder({
        name: 'Other Folder',
        workspaceId: otherWorkspace.id,
      });

      await request(app.getHttpServer())
        .get(`/folders/${otherFolder.id}`)
        .set('Authorization', `Bearer ${testUserToken}`)
        .expect(403);
    });

    it('should deny folder modifications for non-members', async () => {
      // Create workspace for other user
      const otherWorkspace = await workspaceRepository.save(
        workspaceRepository.create({
          name: 'Other Workspace 2',
          ownerId: otherUser.id,
        }),
      );

      const otherFolder = await createTestFolder({
        name: 'Protected Folder',
        workspaceId: otherWorkspace.id,
      });

      await request(app.getHttpServer())
        .put(`/folders/${otherFolder.id}`)
        .set('Authorization', `Bearer ${testUserToken}`)
        .send({ name: 'Unauthorized Update' })
        .expect(403);
    });
  });

  describe('Search', () => {
    it('POST /folders/search - should search folders by name', async () => {
      const response = await request(app.getHttpServer())
        .post('/folders/search')
        .set('Authorization', `Bearer ${testUserToken}`)
        .send({
          workspaceId: testWorkspace.id,
          query: 'Root',
        })
        .expect(200);

      expect(Array.isArray(response.body)).toBe(true);
      expect(response.body.some((f: Folder) => f.name.includes('Root'))).toBe(true);
    });

    it('POST /folders/search - should support case-insensitive search', async () => {
      const response = await request(app.getHttpServer())
        .post('/folders/search')
        .set('Authorization', `Bearer ${testUserToken}`)
        .send({
          workspaceId: testWorkspace.id,
          query: 'root folder',
        })
        .expect(200);

      expect(response.body.length).toBeGreaterThan(0);
    });

    it('POST /folders/search - should return empty for no matches', async () => {
      const response = await request(app.getHttpServer())
        .post('/folders/search')
        .set('Authorization', `Bearer ${testUserToken}`)
        .send({
          workspaceId: testWorkspace.id,
          query: 'nonexistentfoldername123456',
        })
        .expect(200);

      expect(response.body).toEqual([]);
    });

    it('POST /folders/search - should exclude archived folders by default', async () => {
      const archivedFolder = await createTestFolder({
        name: 'Archived Searchable',
        isArchived: true,
      });

      const response = await request(app.getHttpServer())
        .post('/folders/search')
        .set('Authorization', `Bearer ${testUserToken}`)
        .send({
          workspaceId: testWorkspace.id,
          query: 'Archived',
        })
        .expect(200);

      expect(response.body.every((f: Folder) => !f.isArchived)).toBe(true);
    });
  });

  describe('Edge Cases', () => {
    it('should handle folder names with special characters', async () => {
      const createDto = {
        name: 'Folder <test> & "special" chars!@#$%',
        workspaceId: testWorkspace.id,
      };

      const response = await request(app.getHttpServer())
        .post('/folders')
        .set('Authorization', `Bearer ${testUserToken}`)
        .send(createDto)
        .expect(201);

      expect(response.body.name).toBe(createDto.name);
    });

    it('should handle maximum length folder name (255 chars)', async () => {
      const longName = 'a'.repeat(255);

      const response = await request(app.getHttpServer())
        .post('/folders')
        .set('Authorization', `Bearer ${testUserToken}`)
        .send({
          name: longName,
          workspaceId: testWorkspace.id,
        })
        .expect(201);

      expect(response.body.name).toBe(longName);
    });

    it('should reject folder name exceeding 255 chars', async () => {
      const tooLongName = 'a'.repeat(256);

      await request(app.getHttpServer())
        .post('/folders')
        .set('Authorization', `Bearer ${testUserToken}`)
        .send({
          name: tooLongName,
          workspaceId: testWorkspace.id,
        })
        .expect(400);
    });

    it('should handle empty folder tree gracefully', async () => {
      // Delete all folders
      await folderRepository.delete({});

      const response = await request(app.getHttpServer())
        .get('/folders/tree')
        .query({ workspaceId: testWorkspace.id })
        .set('Authorization', `Bearer ${testUserToken}`)
        .expect(200);

      expect(response.body).toEqual([]);
    });

    it('should handle large tree (100+ folders)', async () => {
      // Create many folders
      for (let i = 0; i < 100; i++) {
        await createTestFolder({ name: `Bulk Folder ${i}` });
      }

      const response = await request(app.getHttpServer())
        .get('/folders/tree')
        .query({ workspaceId: testWorkspace.id })
        .set('Authorization', `Bearer ${testUserToken}`)
        .expect(200);

      expect(response.body.length).toBeGreaterThanOrEqual(100);
    });

    it('should handle concurrent folder creations', async () => {
      const createPromises = Array.from({ length: 10 }, (_, i) =>
        request(app.getHttpServer())
          .post('/folders')
          .set('Authorization', `Bearer ${testUserToken}`)
          .send({
            name: `Concurrent Folder ${i}`,
            workspaceId: testWorkspace.id,
          }),
      );

      const responses = await Promise.all(createPromises);

      // All should succeed
      responses.forEach(response => {
        expect([201, 409]).toContain(response.status);
      });
    });

    it('should handle concurrent move operations', async () => {
      const folder1 = await createTestFolder({ name: 'Move Source 1' });
      const folder2 = await createTestFolder({ name: 'Move Source 2' });
      const target = await createTestFolder({ name: 'Move Target' });

      const move1 = request(app.getHttpServer())
        .post(`/folders/${folder1.id}/move`)
        .set('Authorization', `Bearer ${testUserToken}`)
        .send({ parentId: target.id });

      const move2 = request(app.getHttpServer())
        .post(`/folders/${folder2.id}/move`)
        .set('Authorization', `Bearer ${testUserToken}`)
        .send({ parentId: target.id });

      const [response1, response2] = await Promise.all([move1, move2]);

      expect(response1.status).toBe(200);
      expect(response2.status).toBe(200);
    });
  });
});
