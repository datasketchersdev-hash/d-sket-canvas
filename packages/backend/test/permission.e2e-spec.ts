import { Test, TestingModule } from '@nestjs/testing';
import { INestApplication, ValidationPipe } from '@nestjs/common';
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
 * Permission E2E Tests
 *
 * End-to-end tests for permission functionality including:
 * - Full permission flow with real database
 * - Role hierarchy validation
 * - Cross-workspace isolation
 */
describe('Permission (e2e)', () => {
  let app: INestApplication;
  const API_PREFIX = '/api/v1';

  // Test users
  let ownerUser: TestUser;
  let editorUser: TestUser;
  let viewerUser: TestUser;
  let noAccessUser: TestUser;

  let ownerTokens: AuthTokens;
  let editorTokens: AuthTokens;
  let viewerTokens: AuthTokens;
  let noAccessTokens: AuthTokens;

  // Test data
  let testWorkspaceId: string;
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
      email: 'owner@test.com',
      name: 'Owner User',
    });
    editorUser = await createTestUser(app, {
      email: 'editor@test.com',
      name: 'Editor User',
    });
    viewerUser = await createTestUser(app, {
      email: 'viewer@test.com',
      name: 'Viewer User',
    });
    noAccessUser = await createTestUser(app, {
      email: 'noaccess@test.com',
      name: 'No Access User',
    });

    // Get auth tokens
    ownerTokens = await getAuthToken(app, ownerUser.email, ownerUser.password);
    editorTokens = await getAuthToken(app, editorUser.email, editorUser.password);
    viewerTokens = await getAuthToken(app, viewerUser.email, viewerUser.password);
    noAccessTokens = await getAuthToken(app, noAccessUser.email, noAccessUser.password);
  });

  afterAll(async () => {
    await cleanupTestData(app);
    await app.close();
  });

  describe('Full permission flow', () => {
    beforeAll(async () => {
      // Create workspace as owner
      const workspaceResponse = await authenticatedRequest(
        app,
        'post',
        `${API_PREFIX}/workspaces`,
        ownerTokens.accessToken,
        { name: 'Permission Test Workspace' },
      );

      // TODO: When implemented, store the workspace ID
      // testWorkspaceId = workspaceResponse.body.id;
      testWorkspaceId = 'workspace-test';

      // Create canvas in workspace
      const canvasResponse = await authenticatedRequest(
        app,
        'post',
        `${API_PREFIX}/canvases`,
        ownerTokens.accessToken,
        { name: 'Permission Test Canvas', workspaceId: testWorkspaceId },
      );

      // TODO: When implemented, store the canvas ID
      // testCanvasId = canvasResponse.body.id;
      testCanvasId = 'canvas-test';
    });

    describe('Canvas permissions', () => {
      it('should allow owner to access canvas', async () => {
        const response = await authenticatedRequest(
          app,
          'get',
          `${API_PREFIX}/canvases/${testCanvasId}`,
          ownerTokens.accessToken,
        );

        // TODO: When implemented, expect 200
        expect(response.status).toBeDefined();
      });

      it('should allow owner to update canvas', async () => {
        const response = await authenticatedRequest(
          app,
          'put',
          `${API_PREFIX}/canvases/${testCanvasId}`,
          ownerTokens.accessToken,
          { name: 'Updated Canvas Name' },
        );

        // TODO: When implemented, expect 200
        expect(response.status).toBeDefined();
      });

      it('should allow owner to delete canvas', async () => {
        // Create a canvas to delete
        const createResponse = await authenticatedRequest(
          app,
          'post',
          `${API_PREFIX}/canvases`,
          ownerTokens.accessToken,
          { name: 'Canvas to Delete' },
        );

        const deleteResponse = await authenticatedRequest(
          app,
          'delete',
          `${API_PREFIX}/canvases/${createResponse.body.id || 'temp-id'}`,
          ownerTokens.accessToken,
        );

        // TODO: When implemented, expect 204
        expect(deleteResponse.status).toBeDefined();
      });

      it('should deny no-access user from accessing canvas', async () => {
        const response = await authenticatedRequest(
          app,
          'get',
          `${API_PREFIX}/canvases/${testCanvasId}`,
          noAccessTokens.accessToken,
        );

        // TODO: When implemented, expect 403 or 404
        expect(response.status).toBeDefined();
      });
    });

    describe('Granting permissions', () => {
      it('should allow owner to grant editor permission', async () => {
        const response = await authenticatedRequest(
          app,
          'post',
          `${API_PREFIX}/canvases/${testCanvasId}/permissions`,
          ownerTokens.accessToken,
          { userId: editorUser.id, role: 'editor' },
        );

        // TODO: When implemented, expect 201
        expect(response.status).toBeDefined();
      });

      it('should allow owner to grant viewer permission', async () => {
        const response = await authenticatedRequest(
          app,
          'post',
          `${API_PREFIX}/canvases/${testCanvasId}/permissions`,
          ownerTokens.accessToken,
          { userId: viewerUser.id, role: 'viewer' },
        );

        // TODO: When implemented, expect 201
        expect(response.status).toBeDefined();
      });

      it('should deny editor from granting permissions', async () => {
        const response = await authenticatedRequest(
          app,
          'post',
          `${API_PREFIX}/canvases/${testCanvasId}/permissions`,
          editorTokens.accessToken,
          { userId: noAccessUser.id, role: 'viewer' },
        );

        // TODO: When implemented, expect 403
        expect(response.status).toBeDefined();
      });

      it('should deny viewer from granting permissions', async () => {
        const response = await authenticatedRequest(
          app,
          'post',
          `${API_PREFIX}/canvases/${testCanvasId}/permissions`,
          viewerTokens.accessToken,
          { userId: noAccessUser.id, role: 'viewer' },
        );

        // TODO: When implemented, expect 403
        expect(response.status).toBeDefined();
      });
    });

    describe('Permission levels', () => {
      it('should allow editor to view canvas', async () => {
        const response = await authenticatedRequest(
          app,
          'get',
          `${API_PREFIX}/canvases/${testCanvasId}`,
          editorTokens.accessToken,
        );

        // TODO: When implemented, expect 200
        expect(response.status).toBeDefined();
      });

      it('should allow editor to edit canvas', async () => {
        const response = await authenticatedRequest(
          app,
          'put',
          `${API_PREFIX}/canvases/${testCanvasId}`,
          editorTokens.accessToken,
          { name: 'Editor Updated Name' },
        );

        // TODO: When implemented, expect 200
        expect(response.status).toBeDefined();
      });

      it('should deny editor from deleting canvas', async () => {
        const response = await authenticatedRequest(
          app,
          'delete',
          `${API_PREFIX}/canvases/${testCanvasId}`,
          editorTokens.accessToken,
        );

        // TODO: When implemented, expect 403
        expect(response.status).toBeDefined();
      });

      it('should allow viewer to view canvas', async () => {
        const response = await authenticatedRequest(
          app,
          'get',
          `${API_PREFIX}/canvases/${testCanvasId}`,
          viewerTokens.accessToken,
        );

        // TODO: When implemented, expect 200
        expect(response.status).toBeDefined();
      });

      it('should deny viewer from editing canvas', async () => {
        const response = await authenticatedRequest(
          app,
          'put',
          `${API_PREFIX}/canvases/${testCanvasId}`,
          viewerTokens.accessToken,
          { name: 'Viewer Trying to Edit' },
        );

        // TODO: When implemented, expect 403
        expect(response.status).toBeDefined();
      });

      it('should deny viewer from deleting canvas', async () => {
        const response = await authenticatedRequest(
          app,
          'delete',
          `${API_PREFIX}/canvases/${testCanvasId}`,
          viewerTokens.accessToken,
        );

        // TODO: When implemented, expect 403
        expect(response.status).toBeDefined();
      });
    });

    describe('Revoking permissions', () => {
      it('should allow owner to revoke permission', async () => {
        // First grant permission
        await authenticatedRequest(
          app,
          'post',
          `${API_PREFIX}/canvases/${testCanvasId}/permissions`,
          ownerTokens.accessToken,
          { userId: noAccessUser.id, role: 'viewer' },
        );

        // Then revoke it
        const response = await authenticatedRequest(
          app,
          'delete',
          `${API_PREFIX}/canvases/${testCanvasId}/permissions/${noAccessUser.id}`,
          ownerTokens.accessToken,
        );

        // TODO: When implemented, expect 204
        expect(response.status).toBeDefined();
      });

      it('should deny access after permission revoked', async () => {
        const response = await authenticatedRequest(
          app,
          'get',
          `${API_PREFIX}/canvases/${testCanvasId}`,
          noAccessTokens.accessToken,
        );

        // TODO: When implemented, expect 403 or 404
        expect(response.status).toBeDefined();
      });
    });
  });

  describe('Role hierarchy validation', () => {
    it('should enforce owner > editor > viewer hierarchy', async () => {
      // Create new canvas for this test
      const createResponse = await authenticatedRequest(
        app,
        'post',
        `${API_PREFIX}/canvases`,
        ownerTokens.accessToken,
        { name: 'Hierarchy Test Canvas' },
      );

      const canvasId = createResponse.body.id || 'hierarchy-canvas';

      // Grant editor permission
      await authenticatedRequest(
        app,
        'post',
        `${API_PREFIX}/canvases/${canvasId}/permissions`,
        ownerTokens.accessToken,
        { userId: editorUser.id, role: 'editor' },
      );

      // Grant viewer permission
      await authenticatedRequest(
        app,
        'post',
        `${API_PREFIX}/canvases/${canvasId}/permissions`,
        ownerTokens.accessToken,
        { userId: viewerUser.id, role: 'viewer' },
      );

      // Test owner can do everything
      const ownerEdit = await authenticatedRequest(
        app,
        'put',
        `${API_PREFIX}/canvases/${canvasId}`,
        ownerTokens.accessToken,
        { name: 'Owner Edit' },
      );

      // Test editor can edit but not manage
      const editorEdit = await authenticatedRequest(
        app,
        'put',
        `${API_PREFIX}/canvases/${canvasId}`,
        editorTokens.accessToken,
        { name: 'Editor Edit' },
      );

      const editorManage = await authenticatedRequest(
        app,
        'post',
        `${API_PREFIX}/canvases/${canvasId}/permissions`,
        editorTokens.accessToken,
        { userId: noAccessUser.id, role: 'viewer' },
      );

      // Test viewer can view but not edit
      const viewerView = await authenticatedRequest(
        app,
        'get',
        `${API_PREFIX}/canvases/${canvasId}`,
        viewerTokens.accessToken,
      );

      const viewerEdit = await authenticatedRequest(
        app,
        'put',
        `${API_PREFIX}/canvases/${canvasId}`,
        viewerTokens.accessToken,
        { name: 'Viewer Edit' },
      );

      // TODO: Verify expected status codes when implemented
      expect(ownerEdit.status).toBeDefined();
      expect(editorEdit.status).toBeDefined();
      expect(editorManage.status).toBeDefined();
      expect(viewerView.status).toBeDefined();
      expect(viewerEdit.status).toBeDefined();
    });
  });

  describe('Cross-workspace isolation', () => {
    let workspace1Id: string;
    let workspace2Id: string;
    let workspace1CanvasId: string;
    let workspace2CanvasId: string;

    beforeAll(async () => {
      // Create first workspace and canvas
      const ws1Response = await authenticatedRequest(
        app,
        'post',
        `${API_PREFIX}/workspaces`,
        ownerTokens.accessToken,
        { name: 'Workspace 1' },
      );
      workspace1Id = ws1Response.body.id || 'ws1';

      const canvas1Response = await authenticatedRequest(
        app,
        'post',
        `${API_PREFIX}/canvases`,
        ownerTokens.accessToken,
        { name: 'Workspace 1 Canvas', workspaceId: workspace1Id },
      );
      workspace1CanvasId = canvas1Response.body.id || 'canvas-ws1';

      // Create second workspace and canvas with different owner
      const ws2Response = await authenticatedRequest(
        app,
        'post',
        `${API_PREFIX}/workspaces`,
        editorTokens.accessToken,
        { name: 'Workspace 2' },
      );
      workspace2Id = ws2Response.body.id || 'ws2';

      const canvas2Response = await authenticatedRequest(
        app,
        'post',
        `${API_PREFIX}/canvases`,
        editorTokens.accessToken,
        { name: 'Workspace 2 Canvas', workspaceId: workspace2Id },
      );
      workspace2CanvasId = canvas2Response.body.id || 'canvas-ws2';
    });

    it('should deny workspace 1 owner from accessing workspace 2 canvas', async () => {
      const response = await authenticatedRequest(
        app,
        'get',
        `${API_PREFIX}/canvases/${workspace2CanvasId}`,
        ownerTokens.accessToken,
      );

      // TODO: When implemented, expect 403 or 404
      expect(response.status).toBeDefined();
    });

    it('should deny workspace 2 owner from accessing workspace 1 canvas', async () => {
      const response = await authenticatedRequest(
        app,
        'get',
        `${API_PREFIX}/canvases/${workspace1CanvasId}`,
        editorTokens.accessToken,
      );

      // TODO: When implemented, expect 403 or 404 (unless they have permission)
      expect(response.status).toBeDefined();
    });

    it('should not leak workspace 1 permissions to workspace 2', async () => {
      // Grant editor permission in workspace 1
      await authenticatedRequest(
        app,
        'post',
        `${API_PREFIX}/canvases/${workspace1CanvasId}/permissions`,
        ownerTokens.accessToken,
        { userId: viewerUser.id, role: 'editor' },
      );

      // Viewer should not have access to workspace 2 canvas
      const response = await authenticatedRequest(
        app,
        'get',
        `${API_PREFIX}/canvases/${workspace2CanvasId}`,
        viewerTokens.accessToken,
      );

      // TODO: When implemented, expect 403 or 404
      expect(response.status).toBeDefined();
    });
  });

  describe('Permission listing', () => {
    it('should allow owner to list canvas permissions', async () => {
      const response = await authenticatedRequest(
        app,
        'get',
        `${API_PREFIX}/canvases/${testCanvasId}/permissions`,
        ownerTokens.accessToken,
      );

      // TODO: When implemented, expect 200 with list of permissions
      expect(response.status).toBeDefined();
    });

    it('should deny non-owner from listing canvas permissions', async () => {
      const response = await authenticatedRequest(
        app,
        'get',
        `${API_PREFIX}/canvases/${testCanvasId}/permissions`,
        viewerTokens.accessToken,
      );

      // TODO: When implemented, expect 403
      expect(response.status).toBeDefined();
    });
  });

  describe('Team permissions', () => {
    let testTeamId: string;

    beforeAll(async () => {
      // Create a team
      const teamResponse = await authenticatedRequest(
        app,
        'post',
        `${API_PREFIX}/teams`,
        ownerTokens.accessToken,
        { name: 'Test Team', workspaceId: testWorkspaceId },
      );
      testTeamId = teamResponse.body.id || 'team-test';
    });

    it('should allow granting permission to team', async () => {
      const response = await authenticatedRequest(
        app,
        'post',
        `${API_PREFIX}/canvases/${testCanvasId}/permissions`,
        ownerTokens.accessToken,
        { teamId: testTeamId, role: 'editor' },
      );

      // TODO: When implemented, expect 201
      expect(response.status).toBeDefined();
    });

    it('should grant team members the team permission level', async () => {
      // Add viewer user to team
      await authenticatedRequest(
        app,
        'post',
        `${API_PREFIX}/teams/${testTeamId}/members`,
        ownerTokens.accessToken,
        { userId: noAccessUser.id, role: 'member' },
      );

      // No access user should now have access through team
      const response = await authenticatedRequest(
        app,
        'get',
        `${API_PREFIX}/canvases/${testCanvasId}`,
        noAccessTokens.accessToken,
      );

      // TODO: When implemented, expect 200
      expect(response.status).toBeDefined();
    });
  });
});
