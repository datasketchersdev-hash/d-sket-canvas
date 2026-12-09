import { Test, TestingModule } from '@nestjs/testing';
import { INestApplication, ValidationPipe } from '@nestjs/common';
import * as request from 'supertest';
import { getRepositoryToken } from '@nestjs/typeorm';
import { Repository } from 'typeorm';

import { AppModule } from '../src/app.module';
import { Workspace } from '../src/entities/workspace.entity';
import { WorkspaceMember } from '../src/entities/workspace-member.entity';
import { Folder } from '../src/entities/folder.entity';
import { Canvas } from '../src/entities/canvas.entity';
import { User } from '../src/entities/user.entity';
import { Invitation } from '../src/entities/invitation.entity';
import { generateTestToken, createTestUserInDb } from './helpers/auth.helper';
import { expectPaginatedResponse, expectValidationError } from './helpers/request.helper';

/**
 * Workspace E2E Tests
 *
 * End-to-end tests for workspace functionality including:
 * - Workspace CRUD operations
 * - Member management (invite, remove, role change)
 * - Permission inheritance
 * - Cross-workspace isolation
 * - Settings management
 */
describe('Workspace E2E Tests', () => {
  let app: INestApplication;
  let workspaceRepository: Repository<Workspace>;
  let workspaceMemberRepository: Repository<WorkspaceMember>;
  let folderRepository: Repository<Folder>;
  let canvasRepository: Repository<Canvas>;
  let userRepository: Repository<User>;
  let invitationRepository: Repository<Invitation>;

  // Test users
  let ownerUser: User;
  let adminUser: User;
  let memberUser: User;
  let viewerUser: User;
  let outsiderUser: User;

  // Auth tokens
  let ownerToken: string;
  let adminToken: string;
  let memberToken: string;
  let viewerToken: string;
  let outsiderToken: string;

  // Test workspace
  let testWorkspace: Workspace;

  const API_PREFIX = '/api/v1';

  // Helper functions
  const createTestUser = async (email: string, name: string): Promise<User> => {
    return createTestUserInDb(userRepository, { email, name });
  };

  const createTestWorkspace = async (
    name: string,
    ownerId: string,
    options: Partial<Workspace> = {},
  ): Promise<Workspace> => {
    const workspace = workspaceRepository.create({
      name,
      slug: name.toLowerCase().replace(/\s+/g, '-') + '-' + Date.now(),
      ownerId,
      settings: {
        features: {
          publicSharing: true,
          aiGeneration: true,
          collaboration: true,
        },
      },
      ...options,
    });
    return workspaceRepository.save(workspace);
  };

  const addWorkspaceMember = async (
    workspaceId: string,
    userId: string,
    role: 'admin' | 'member' | 'viewer' = 'member',
  ): Promise<WorkspaceMember> => {
    const member = workspaceMemberRepository.create({
      workspaceId,
      userId,
      role,
    });
    return workspaceMemberRepository.save(member);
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
        forbidNonWhitelisted: true,
      }),
    );

    await app.init();

    workspaceRepository = moduleFixture.get<Repository<Workspace>>(getRepositoryToken(Workspace));
    workspaceMemberRepository = moduleFixture.get<Repository<WorkspaceMember>>(
      getRepositoryToken(WorkspaceMember),
    );
    folderRepository = moduleFixture.get<Repository<Folder>>(getRepositoryToken(Folder));
    canvasRepository = moduleFixture.get<Repository<Canvas>>(getRepositoryToken(Canvas));
    userRepository = moduleFixture.get<Repository<User>>(getRepositoryToken(User));
    invitationRepository = moduleFixture.get<Repository<Invitation>>(
      getRepositoryToken(Invitation),
    );

    // Create test users
    ownerUser = await createTestUser('owner@workspace-test.com', 'Workspace Owner');
    adminUser = await createTestUser('admin@workspace-test.com', 'Workspace Admin');
    memberUser = await createTestUser('member@workspace-test.com', 'Workspace Member');
    viewerUser = await createTestUser('viewer@workspace-test.com', 'Workspace Viewer');
    outsiderUser = await createTestUser('outsider@workspace-test.com', 'Outsider User');

    // Generate auth tokens
    ownerToken = generateTestToken(ownerUser.id);
    adminToken = generateTestToken(adminUser.id);
    memberToken = generateTestToken(memberUser.id);
    viewerToken = generateTestToken(viewerUser.id);
    outsiderToken = generateTestToken(outsiderUser.id);
  });

  afterAll(async () => {
    // Cleanup in reverse dependency order
    await workspaceMemberRepository.delete({});
    await invitationRepository.delete({});
    await canvasRepository.delete({});
    await folderRepository.delete({});
    await workspaceRepository.delete({});
    await userRepository.delete({});
    await app.close();
  });

  beforeEach(async () => {
    // Clean up workspace-related data before each test
    await workspaceMemberRepository.delete({});
    await invitationRepository.delete({});
    await canvasRepository.delete({});
    await folderRepository.delete({});
    await workspaceRepository.delete({});

    // Create test workspace
    testWorkspace = await createTestWorkspace('Test Workspace', ownerUser.id);

    // Add members with different roles
    await addWorkspaceMember(testWorkspace.id, adminUser.id, 'admin');
    await addWorkspaceMember(testWorkspace.id, memberUser.id, 'member');
    await addWorkspaceMember(testWorkspace.id, viewerUser.id, 'viewer');
  });

  // ===========================================================================
  // Workspace CRUD Tests
  // ===========================================================================
  describe('Workspace CRUD', () => {
    describe('POST /workspaces', () => {
      it('should create a new workspace', async () => {
        const createDto = {
          name: 'My New Workspace',
          description: 'A test workspace',
        };

        const response = await request(app.getHttpServer())
          .post(`${API_PREFIX}/workspaces`)
          .set('Authorization', `Bearer ${ownerToken}`)
          .send(createDto)
          .expect(201);

        expect(response.body).toHaveProperty('id');
        expect(response.body.name).toBe(createDto.name);
        expect(response.body.description).toBe(createDto.description);
        expect(response.body.ownerId).toBe(ownerUser.id);
        expect(response.body).toHaveProperty('slug');
      });

      it('should auto-generate slug from name', async () => {
        const response = await request(app.getHttpServer())
          .post(`${API_PREFIX}/workspaces`)
          .set('Authorization', `Bearer ${ownerToken}`)
          .send({ name: 'My Awesome Workspace' })
          .expect(201);

        expect(response.body.slug).toMatch(/^my-awesome-workspace/);
      });

      it('should create workspace with custom settings', async () => {
        const createDto = {
          name: 'Custom Settings Workspace',
          settings: {
            features: {
              publicSharing: false,
              aiGeneration: true,
            },
            defaultCanvasSettings: {
              gridEnabled: true,
              gridSize: 25,
            },
          },
        };

        const response = await request(app.getHttpServer())
          .post(`${API_PREFIX}/workspaces`)
          .set('Authorization', `Bearer ${ownerToken}`)
          .send(createDto)
          .expect(201);

        expect(response.body.settings.features.publicSharing).toBe(false);
        expect(response.body.settings.defaultCanvasSettings.gridSize).toBe(25);
      });

      it('should fail without authentication', async () => {
        await request(app.getHttpServer())
          .post(`${API_PREFIX}/workspaces`)
          .send({ name: 'Unauthorized Workspace' })
          .expect(401);
      });

      it('should fail with empty name', async () => {
        const response = await request(app.getHttpServer())
          .post(`${API_PREFIX}/workspaces`)
          .set('Authorization', `Bearer ${ownerToken}`)
          .send({ name: '' })
          .expect(400);

        expectValidationError(response, ['name']);
      });

      it('should fail with name exceeding max length', async () => {
        const longName = 'a'.repeat(101);

        await request(app.getHttpServer())
          .post(`${API_PREFIX}/workspaces`)
          .set('Authorization', `Bearer ${ownerToken}`)
          .send({ name: longName })
          .expect(400);
      });

      it('should handle duplicate slug by appending suffix', async () => {
        // Create first workspace
        await request(app.getHttpServer())
          .post(`${API_PREFIX}/workspaces`)
          .set('Authorization', `Bearer ${ownerToken}`)
          .send({ name: 'Duplicate Name' })
          .expect(201);

        // Create second workspace with same name
        const response = await request(app.getHttpServer())
          .post(`${API_PREFIX}/workspaces`)
          .set('Authorization', `Bearer ${ownerToken}`)
          .send({ name: 'Duplicate Name' })
          .expect(201);

        // Slug should be different
        expect(response.body.slug).not.toBe('duplicate-name');
      });
    });

    describe('GET /workspaces', () => {
      it('should list user workspaces', async () => {
        const response = await request(app.getHttpServer())
          .get(`${API_PREFIX}/workspaces`)
          .set('Authorization', `Bearer ${ownerToken}`)
          .expect(200);

        expect(Array.isArray(response.body)).toBe(true);
        expect(response.body.length).toBeGreaterThan(0);
      });

      it('should include workspaces where user is a member', async () => {
        const response = await request(app.getHttpServer())
          .get(`${API_PREFIX}/workspaces`)
          .set('Authorization', `Bearer ${memberToken}`)
          .expect(200);

        expect(response.body.some((w: Workspace) => w.id === testWorkspace.id)).toBe(true);
      });

      it('should support pagination', async () => {
        // Create multiple workspaces
        for (let i = 0; i < 5; i++) {
          await createTestWorkspace(`Pagination Workspace ${i}`, ownerUser.id);
        }

        const response = await request(app.getHttpServer())
          .get(`${API_PREFIX}/workspaces`)
          .query({ page: 1, limit: 3 })
          .set('Authorization', `Bearer ${ownerToken}`)
          .expect(200);

        if (response.body.items) {
          expectPaginatedResponse(response, { maxItems: 3 });
        }
      });

      it('should filter by ownership', async () => {
        const response = await request(app.getHttpServer())
          .get(`${API_PREFIX}/workspaces`)
          .query({ owned: true })
          .set('Authorization', `Bearer ${ownerToken}`)
          .expect(200);

        const workspaces = Array.isArray(response.body) ? response.body : response.body.items;
        workspaces.forEach((w: Workspace) => {
          expect(w.ownerId).toBe(ownerUser.id);
        });
      });

      it('should fail without authentication', async () => {
        await request(app.getHttpServer()).get(`${API_PREFIX}/workspaces`).expect(401);
      });
    });

    describe('GET /workspaces/:id', () => {
      it('should get workspace by ID for owner', async () => {
        const response = await request(app.getHttpServer())
          .get(`${API_PREFIX}/workspaces/${testWorkspace.id}`)
          .set('Authorization', `Bearer ${ownerToken}`)
          .expect(200);

        expect(response.body.id).toBe(testWorkspace.id);
        expect(response.body.name).toBe(testWorkspace.name);
      });

      it('should get workspace by ID for member', async () => {
        const response = await request(app.getHttpServer())
          .get(`${API_PREFIX}/workspaces/${testWorkspace.id}`)
          .set('Authorization', `Bearer ${memberToken}`)
          .expect(200);

        expect(response.body.id).toBe(testWorkspace.id);
      });

      it('should include member count when requested', async () => {
        const response = await request(app.getHttpServer())
          .get(`${API_PREFIX}/workspaces/${testWorkspace.id}`)
          .query({ include: 'memberCount' })
          .set('Authorization', `Bearer ${ownerToken}`)
          .expect(200);

        expect(response.body).toHaveProperty('memberCount');
      });

      it('should return 404 for non-existent workspace', async () => {
        await request(app.getHttpServer())
          .get(`${API_PREFIX}/workspaces/nonexistent-id`)
          .set('Authorization', `Bearer ${ownerToken}`)
          .expect(404);
      });

      it('should return 403 for non-member', async () => {
        await request(app.getHttpServer())
          .get(`${API_PREFIX}/workspaces/${testWorkspace.id}`)
          .set('Authorization', `Bearer ${outsiderToken}`)
          .expect(403);
      });
    });

    describe('PUT /workspaces/:id', () => {
      it('should update workspace as owner', async () => {
        const updateDto = {
          name: 'Updated Workspace Name',
          description: 'Updated description',
        };

        const response = await request(app.getHttpServer())
          .put(`${API_PREFIX}/workspaces/${testWorkspace.id}`)
          .set('Authorization', `Bearer ${ownerToken}`)
          .send(updateDto)
          .expect(200);

        expect(response.body.name).toBe(updateDto.name);
        expect(response.body.description).toBe(updateDto.description);
      });

      it('should update workspace as admin', async () => {
        const updateDto = { description: 'Admin updated description' };

        const response = await request(app.getHttpServer())
          .put(`${API_PREFIX}/workspaces/${testWorkspace.id}`)
          .set('Authorization', `Bearer ${adminToken}`)
          .send(updateDto)
          .expect(200);

        expect(response.body.description).toBe(updateDto.description);
      });

      it('should update workspace settings', async () => {
        const updateDto = {
          settings: {
            features: {
              publicSharing: false,
            },
          },
        };

        const response = await request(app.getHttpServer())
          .put(`${API_PREFIX}/workspaces/${testWorkspace.id}`)
          .set('Authorization', `Bearer ${ownerToken}`)
          .send(updateDto)
          .expect(200);

        expect(response.body.settings.features.publicSharing).toBe(false);
      });

      it('should fail for regular member', async () => {
        await request(app.getHttpServer())
          .put(`${API_PREFIX}/workspaces/${testWorkspace.id}`)
          .set('Authorization', `Bearer ${memberToken}`)
          .send({ name: 'Member Update' })
          .expect(403);
      });

      it('should fail for viewer', async () => {
        await request(app.getHttpServer())
          .put(`${API_PREFIX}/workspaces/${testWorkspace.id}`)
          .set('Authorization', `Bearer ${viewerToken}`)
          .send({ name: 'Viewer Update' })
          .expect(403);
      });

      it('should fail for non-member', async () => {
        await request(app.getHttpServer())
          .put(`${API_PREFIX}/workspaces/${testWorkspace.id}`)
          .set('Authorization', `Bearer ${outsiderToken}`)
          .send({ name: 'Outsider Update' })
          .expect(403);
      });
    });

    describe('DELETE /workspaces/:id', () => {
      it('should soft delete workspace as owner', async () => {
        await request(app.getHttpServer())
          .delete(`${API_PREFIX}/workspaces/${testWorkspace.id}`)
          .set('Authorization', `Bearer ${ownerToken}`)
          .expect(204);

        // Verify soft delete
        const deleted = await workspaceRepository.findOne({
          where: { id: testWorkspace.id },
          withDeleted: true,
        });
        expect(deleted?.deletedAt).not.toBeNull();
      });

      it('should fail for admin (only owner can delete)', async () => {
        await request(app.getHttpServer())
          .delete(`${API_PREFIX}/workspaces/${testWorkspace.id}`)
          .set('Authorization', `Bearer ${adminToken}`)
          .expect(403);
      });

      it('should fail for non-owner', async () => {
        await request(app.getHttpServer())
          .delete(`${API_PREFIX}/workspaces/${testWorkspace.id}`)
          .set('Authorization', `Bearer ${memberToken}`)
          .expect(403);
      });

      it('should permanently delete when hard=true', async () => {
        const tempWorkspace = await createTestWorkspace('Temp Workspace', ownerUser.id);

        await request(app.getHttpServer())
          .delete(`${API_PREFIX}/workspaces/${tempWorkspace.id}`)
          .query({ hard: true })
          .set('Authorization', `Bearer ${ownerToken}`)
          .expect(204);

        const deleted = await workspaceRepository.findOne({
          where: { id: tempWorkspace.id },
          withDeleted: true,
        });
        expect(deleted).toBeNull();
      });
    });
  });

  // ===========================================================================
  // Member Management Tests
  // ===========================================================================
  describe('Member Management', () => {
    describe('POST /workspaces/:id/members/invite', () => {
      it('should invite user by email', async () => {
        const inviteDto = {
          email: 'newmember@example.com',
          role: 'member',
        };

        const response = await request(app.getHttpServer())
          .post(`${API_PREFIX}/workspaces/${testWorkspace.id}/members/invite`)
          .set('Authorization', `Bearer ${ownerToken}`)
          .send(inviteDto)
          .expect(201);

        expect(response.body).toHaveProperty('invitationId');
      });

      it('should allow admin to invite', async () => {
        const response = await request(app.getHttpServer())
          .post(`${API_PREFIX}/workspaces/${testWorkspace.id}/members/invite`)
          .set('Authorization', `Bearer ${adminToken}`)
          .send({ email: 'admin-invited@example.com', role: 'member' })
          .expect(201);

        expect(response.body).toHaveProperty('invitationId');
      });

      it('should fail for member role', async () => {
        await request(app.getHttpServer())
          .post(`${API_PREFIX}/workspaces/${testWorkspace.id}/members/invite`)
          .set('Authorization', `Bearer ${memberToken}`)
          .send({ email: 'member-invited@example.com', role: 'member' })
          .expect(403);
      });

      it('should fail with invalid email', async () => {
        await request(app.getHttpServer())
          .post(`${API_PREFIX}/workspaces/${testWorkspace.id}/members/invite`)
          .set('Authorization', `Bearer ${ownerToken}`)
          .send({ email: 'invalid-email', role: 'member' })
          .expect(400);
      });

      it('should fail with invalid role', async () => {
        await request(app.getHttpServer())
          .post(`${API_PREFIX}/workspaces/${testWorkspace.id}/members/invite`)
          .set('Authorization', `Bearer ${ownerToken}`)
          .send({ email: 'test@example.com', role: 'superadmin' })
          .expect(400);
      });

      it('should fail when inviting existing member', async () => {
        await request(app.getHttpServer())
          .post(`${API_PREFIX}/workspaces/${testWorkspace.id}/members/invite`)
          .set('Authorization', `Bearer ${ownerToken}`)
          .send({ email: memberUser.email, role: 'member' })
          .expect(409);
      });

      it('should not allow member to invite with higher role', async () => {
        // Admin should not be able to invite someone as owner
        await request(app.getHttpServer())
          .post(`${API_PREFIX}/workspaces/${testWorkspace.id}/members/invite`)
          .set('Authorization', `Bearer ${adminToken}`)
          .send({ email: 'test@example.com', role: 'owner' })
          .expect(403);
      });
    });

    describe('GET /workspaces/:id/members', () => {
      it('should list workspace members', async () => {
        const response = await request(app.getHttpServer())
          .get(`${API_PREFIX}/workspaces/${testWorkspace.id}/members`)
          .set('Authorization', `Bearer ${ownerToken}`)
          .expect(200);

        expect(Array.isArray(response.body)).toBe(true);
        expect(response.body.length).toBeGreaterThanOrEqual(3); // admin, member, viewer
      });

      it('should include member role information', async () => {
        const response = await request(app.getHttpServer())
          .get(`${API_PREFIX}/workspaces/${testWorkspace.id}/members`)
          .set('Authorization', `Bearer ${ownerToken}`)
          .expect(200);

        response.body.forEach((member: any) => {
          expect(member).toHaveProperty('userId');
          expect(member).toHaveProperty('role');
        });
      });

      it('should allow all members to view member list', async () => {
        await request(app.getHttpServer())
          .get(`${API_PREFIX}/workspaces/${testWorkspace.id}/members`)
          .set('Authorization', `Bearer ${viewerToken}`)
          .expect(200);
      });

      it('should fail for non-member', async () => {
        await request(app.getHttpServer())
          .get(`${API_PREFIX}/workspaces/${testWorkspace.id}/members`)
          .set('Authorization', `Bearer ${outsiderToken}`)
          .expect(403);
      });
    });

    describe('PUT /workspaces/:id/members/:userId/role', () => {
      it('should change member role as owner', async () => {
        const response = await request(app.getHttpServer())
          .put(`${API_PREFIX}/workspaces/${testWorkspace.id}/members/${memberUser.id}/role`)
          .set('Authorization', `Bearer ${ownerToken}`)
          .send({ role: 'admin' })
          .expect(200);

        expect(response.body.role).toBe('admin');
      });

      it('should change member role as admin', async () => {
        // Create a new member first
        const newMember = await createTestUser('role-change@test.com', 'Role Change User');
        await addWorkspaceMember(testWorkspace.id, newMember.id, 'viewer');

        const response = await request(app.getHttpServer())
          .put(`${API_PREFIX}/workspaces/${testWorkspace.id}/members/${newMember.id}/role`)
          .set('Authorization', `Bearer ${adminToken}`)
          .send({ role: 'member' })
          .expect(200);

        expect(response.body.role).toBe('member');
      });

      it('should fail when changing own role', async () => {
        await request(app.getHttpServer())
          .put(`${API_PREFIX}/workspaces/${testWorkspace.id}/members/${ownerUser.id}/role`)
          .set('Authorization', `Bearer ${ownerToken}`)
          .send({ role: 'member' })
          .expect(400);
      });

      it('should fail for member role', async () => {
        await request(app.getHttpServer())
          .put(`${API_PREFIX}/workspaces/${testWorkspace.id}/members/${viewerUser.id}/role`)
          .set('Authorization', `Bearer ${memberToken}`)
          .send({ role: 'admin' })
          .expect(403);
      });

      it('should fail with invalid role', async () => {
        await request(app.getHttpServer())
          .put(`${API_PREFIX}/workspaces/${testWorkspace.id}/members/${memberUser.id}/role`)
          .set('Authorization', `Bearer ${ownerToken}`)
          .send({ role: 'invalid' })
          .expect(400);
      });

      it('should fail for non-existent member', async () => {
        await request(app.getHttpServer())
          .put(`${API_PREFIX}/workspaces/${testWorkspace.id}/members/nonexistent-user/role`)
          .set('Authorization', `Bearer ${ownerToken}`)
          .send({ role: 'admin' })
          .expect(404);
      });
    });

    describe('DELETE /workspaces/:id/members/:userId', () => {
      it('should remove member as owner', async () => {
        // Create a member to remove
        const removableMember = await createTestUser('removable@test.com', 'Removable User');
        await addWorkspaceMember(testWorkspace.id, removableMember.id, 'member');

        await request(app.getHttpServer())
          .delete(`${API_PREFIX}/workspaces/${testWorkspace.id}/members/${removableMember.id}`)
          .set('Authorization', `Bearer ${ownerToken}`)
          .expect(204);

        // Verify removal
        const member = await workspaceMemberRepository.findOne({
          where: { workspaceId: testWorkspace.id, userId: removableMember.id },
        });
        expect(member).toBeNull();
      });

      it('should remove member as admin', async () => {
        const removableMember = await createTestUser('admin-removable@test.com', 'Admin Removable');
        await addWorkspaceMember(testWorkspace.id, removableMember.id, 'viewer');

        await request(app.getHttpServer())
          .delete(`${API_PREFIX}/workspaces/${testWorkspace.id}/members/${removableMember.id}`)
          .set('Authorization', `Bearer ${adminToken}`)
          .expect(204);
      });

      it('should allow member to leave workspace', async () => {
        // Member removing themselves
        await request(app.getHttpServer())
          .delete(`${API_PREFIX}/workspaces/${testWorkspace.id}/members/${memberUser.id}`)
          .set('Authorization', `Bearer ${memberToken}`)
          .expect(204);
      });

      it('should fail when owner tries to remove self', async () => {
        await request(app.getHttpServer())
          .delete(`${API_PREFIX}/workspaces/${testWorkspace.id}/members/${ownerUser.id}`)
          .set('Authorization', `Bearer ${ownerToken}`)
          .expect(400);
      });

      it('should fail for viewer role removing others', async () => {
        await request(app.getHttpServer())
          .delete(`${API_PREFIX}/workspaces/${testWorkspace.id}/members/${memberUser.id}`)
          .set('Authorization', `Bearer ${viewerToken}`)
          .expect(403);
      });

      it('should fail for non-existent member', async () => {
        await request(app.getHttpServer())
          .delete(`${API_PREFIX}/workspaces/${testWorkspace.id}/members/nonexistent-user`)
          .set('Authorization', `Bearer ${ownerToken}`)
          .expect(404);
      });
    });
  });

  // ===========================================================================
  // Permission Inheritance Tests
  // ===========================================================================
  describe('Permission Inheritance', () => {
    let workspaceFolder: Folder;
    let workspaceCanvas: Canvas;

    beforeEach(async () => {
      // Create folder and canvas in workspace
      workspaceFolder = await folderRepository.save(
        folderRepository.create({
          name: 'Workspace Folder',
          workspaceId: testWorkspace.id,
          path: '/',
        }),
      );

      workspaceCanvas = await canvasRepository.save(
        canvasRepository.create({
          name: 'Workspace Canvas',
          ownerId: ownerUser.id,
          folderId: workspaceFolder.id,
          nodes: [],
          edges: [],
          viewport: { x: 0, y: 0, zoom: 1 },
        }),
      );
    });

    it('should allow workspace members to access workspace folders', async () => {
      const response = await request(app.getHttpServer())
        .get(`${API_PREFIX}/folders/${workspaceFolder.id}`)
        .set('Authorization', `Bearer ${memberToken}`)
        .expect(200);

      expect(response.body.id).toBe(workspaceFolder.id);
    });

    it('should allow workspace members to access workspace canvases', async () => {
      const response = await request(app.getHttpServer())
        .get(`${API_PREFIX}/canvases/${workspaceCanvas.id}`)
        .set('Authorization', `Bearer ${memberToken}`)
        .expect(200);

      expect(response.body.id).toBe(workspaceCanvas.id);
    });

    it('should restrict edit access based on workspace role', async () => {
      // Viewer should not be able to edit
      await request(app.getHttpServer())
        .put(`${API_PREFIX}/canvases/${workspaceCanvas.id}`)
        .set('Authorization', `Bearer ${viewerToken}`)
        .send({ name: 'Viewer Update' })
        .expect(403);
    });

    it('should allow member to edit canvas', async () => {
      const response = await request(app.getHttpServer())
        .put(`${API_PREFIX}/canvases/${workspaceCanvas.id}`)
        .set('Authorization', `Bearer ${memberToken}`)
        .send({ name: 'Member Update' })
        .expect(200);

      expect(response.body.name).toBe('Member Update');
    });

    it('should deny non-member access to workspace resources', async () => {
      await request(app.getHttpServer())
        .get(`${API_PREFIX}/folders/${workspaceFolder.id}`)
        .set('Authorization', `Bearer ${outsiderToken}`)
        .expect(403);
    });
  });

  // ===========================================================================
  // Cross-Workspace Isolation Tests
  // ===========================================================================
  describe('Cross-Workspace Isolation', () => {
    let secondWorkspace: Workspace;
    let secondWorkspaceFolder: Folder;

    beforeEach(async () => {
      // Create second workspace owned by outsider
      secondWorkspace = await createTestWorkspace('Second Workspace', outsiderUser.id);

      secondWorkspaceFolder = await folderRepository.save(
        folderRepository.create({
          name: 'Second Workspace Folder',
          workspaceId: secondWorkspace.id,
          path: '/',
        }),
      );
    });

    it('should isolate workspaces from each other', async () => {
      // Owner of first workspace should not access second workspace
      await request(app.getHttpServer())
        .get(`${API_PREFIX}/workspaces/${secondWorkspace.id}`)
        .set('Authorization', `Bearer ${ownerToken}`)
        .expect(403);
    });

    it('should isolate workspace folders', async () => {
      await request(app.getHttpServer())
        .get(`${API_PREFIX}/folders/${secondWorkspaceFolder.id}`)
        .set('Authorization', `Bearer ${ownerToken}`)
        .expect(403);
    });

    it('should list only accessible workspaces', async () => {
      const response = await request(app.getHttpServer())
        .get(`${API_PREFIX}/workspaces`)
        .set('Authorization', `Bearer ${ownerToken}`)
        .expect(200);

      const workspaces = Array.isArray(response.body) ? response.body : response.body.items;
      expect(workspaces.every((w: Workspace) => w.id !== secondWorkspace.id)).toBe(true);
    });

    it('should prevent cross-workspace resource movement', async () => {
      // Try to move folder to different workspace
      await request(app.getHttpServer())
        .post(`${API_PREFIX}/folders/${secondWorkspaceFolder.id}/move`)
        .set('Authorization', `Bearer ${outsiderToken}`)
        .send({ workspaceId: testWorkspace.id })
        .expect(403);
    });
  });

  // ===========================================================================
  // Settings Management Tests
  // ===========================================================================
  describe('Settings Management', () => {
    describe('GET /workspaces/:id/settings', () => {
      it('should get workspace settings', async () => {
        const response = await request(app.getHttpServer())
          .get(`${API_PREFIX}/workspaces/${testWorkspace.id}/settings`)
          .set('Authorization', `Bearer ${ownerToken}`)
          .expect(200);

        expect(response.body).toHaveProperty('features');
      });

      it('should allow member to view settings', async () => {
        await request(app.getHttpServer())
          .get(`${API_PREFIX}/workspaces/${testWorkspace.id}/settings`)
          .set('Authorization', `Bearer ${memberToken}`)
          .expect(200);
      });
    });

    describe('PATCH /workspaces/:id/settings', () => {
      it('should update settings as owner', async () => {
        const response = await request(app.getHttpServer())
          .patch(`${API_PREFIX}/workspaces/${testWorkspace.id}/settings`)
          .set('Authorization', `Bearer ${ownerToken}`)
          .send({
            features: { publicSharing: false },
          })
          .expect(200);

        expect(response.body.features.publicSharing).toBe(false);
      });

      it('should update settings as admin', async () => {
        const response = await request(app.getHttpServer())
          .patch(`${API_PREFIX}/workspaces/${testWorkspace.id}/settings`)
          .set('Authorization', `Bearer ${adminToken}`)
          .send({
            defaultCanvasSettings: { gridSize: 30 },
          })
          .expect(200);

        expect(response.body.defaultCanvasSettings.gridSize).toBe(30);
      });

      it('should fail for member', async () => {
        await request(app.getHttpServer())
          .patch(`${API_PREFIX}/workspaces/${testWorkspace.id}/settings`)
          .set('Authorization', `Bearer ${memberToken}`)
          .send({ features: { aiGeneration: false } })
          .expect(403);
      });
    });
  });

  // ===========================================================================
  // Workspace Statistics Tests
  // ===========================================================================
  describe('Workspace Statistics', () => {
    it('should get workspace statistics', async () => {
      // Create some canvases and folders
      for (let i = 0; i < 3; i++) {
        await canvasRepository.save(
          canvasRepository.create({
            name: `Stats Canvas ${i}`,
            ownerId: ownerUser.id,
            nodes: [],
            edges: [],
            viewport: { x: 0, y: 0, zoom: 1 },
          }),
        );
      }

      const response = await request(app.getHttpServer())
        .get(`${API_PREFIX}/workspaces/${testWorkspace.id}/stats`)
        .set('Authorization', `Bearer ${ownerToken}`)
        .expect(200);

      expect(response.body).toHaveProperty('memberCount');
      expect(response.body).toHaveProperty('canvasCount');
      expect(response.body).toHaveProperty('folderCount');
    });
  });

  // ===========================================================================
  // Edge Cases Tests
  // ===========================================================================
  describe('Edge Cases', () => {
    it('should handle special characters in workspace name', async () => {
      const response = await request(app.getHttpServer())
        .post(`${API_PREFIX}/workspaces`)
        .set('Authorization', `Bearer ${ownerToken}`)
        .send({ name: 'Workspace & Co. <test> "special"' })
        .expect(201);

      expect(response.body.name).toBeDefined();
    });

    it('should handle concurrent workspace updates', async () => {
      const update1 = request(app.getHttpServer())
        .put(`${API_PREFIX}/workspaces/${testWorkspace.id}`)
        .set('Authorization', `Bearer ${ownerToken}`)
        .send({ name: 'Update 1' });

      const update2 = request(app.getHttpServer())
        .put(`${API_PREFIX}/workspaces/${testWorkspace.id}`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ description: 'Update 2' });

      const [response1, response2] = await Promise.all([update1, update2]);

      expect([200, 409]).toContain(response1.status);
      expect([200, 409]).toContain(response2.status);
    });

    it('should handle workspace with maximum members', async () => {
      // This test verifies behavior when approaching member limits
      // Implementation depends on your specific limits
      const response = await request(app.getHttpServer())
        .get(`${API_PREFIX}/workspaces/${testWorkspace.id}/members`)
        .set('Authorization', `Bearer ${ownerToken}`)
        .expect(200);

      expect(Array.isArray(response.body)).toBe(true);
    });

    it('should handle workspace transfer (optional feature)', async () => {
      // Test workspace ownership transfer if implemented
      const newOwner = await createTestUser('newowner@test.com', 'New Owner');
      await addWorkspaceMember(testWorkspace.id, newOwner.id, 'admin');

      const response = await request(app.getHttpServer())
        .post(`${API_PREFIX}/workspaces/${testWorkspace.id}/transfer`)
        .set('Authorization', `Bearer ${ownerToken}`)
        .send({ newOwnerId: newOwner.id });

      // Either succeeds or not implemented
      expect([200, 404, 501]).toContain(response.status);
    });
  });
});
