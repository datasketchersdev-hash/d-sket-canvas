import { Test, TestingModule } from '@nestjs/testing';
import {
  PERMISSION_CANVAS_REPOSITORY, PERMISSION_WORKSPACE_REPOSITORY,
  PERMISSION_CANVAS_PERMISSION_REPOSITORY, PERMISSION_WORKSPACE_MEMBER_REPOSITORY,
  PERMISSION_TEAM_MEMBER_REPOSITORY,
} from '../repositories';
import { NotFoundException, Logger } from '@nestjs/common';
import { PermissionService } from '../permission.service';
import {
  CanvasPermissionRole,
  WorkspaceMemberRole,
} from '../../../entities';
import { CacheService } from '../../../common/cache';

/**
 * Permission Service — null-safety audit tests
 *
 * Tests null/undefined return paths from:
 * - getUserRoleForCanvas (null when no access)
 * - getUserTeamRole (null when not a member)
 * - getUserWorkspaceRole (null when not a member; NotFoundException when workspace missing)
 *
 * Also covers defensive switch default cases added 2026-03-10.
 */

const mockCanvasRepo = { findOne: jest.fn() };
const mockWorkspaceRepo = { findOne: jest.fn() };
const mockCanvasPermissionRepo = { findOne: jest.fn(), findAll: jest.fn() };
const mockWorkspaceMemberRepo = { findOne: jest.fn() };
const mockTeamMemberRepo = { findOne: jest.fn() };
const mockCacheService = {
  getOrSet: jest.fn((key: string, fn: () => unknown) => fn()),
  get: jest.fn(),
  set: jest.fn(),
  del: jest.fn(),
  delByPattern: jest.fn(),
};

describe('PermissionService — null-safety', () => {
  let service: PermissionService;

  const USER_ID = 'user-null-test';
  const CANVAS_ID = 'canvas-null-test';
  const WORKSPACE_ID = 'workspace-null-test';
  const TEAM_ID = 'team-null-test';

  const baseCanvas = {
    id: CANVAS_ID,
    ownerId: 'other-user',
    isPublic: false,
    folderId: null,
    folder: null,
  };

  beforeEach(async () => {
    jest.resetAllMocks();
    mockCacheService.getOrSet.mockImplementation((_key: string, fn: () => unknown) => fn());

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        PermissionService,
        { provide: PERMISSION_CANVAS_REPOSITORY, useValue: mockCanvasRepo },
        { provide: PERMISSION_WORKSPACE_REPOSITORY, useValue: mockWorkspaceRepo },
        { provide: PERMISSION_CANVAS_PERMISSION_REPOSITORY, useValue: mockCanvasPermissionRepo },
        { provide: PERMISSION_WORKSPACE_MEMBER_REPOSITORY, useValue: mockWorkspaceMemberRepo },
        { provide: PERMISSION_TEAM_MEMBER_REPOSITORY, useValue: mockTeamMemberRepo },
        { provide: CacheService, useValue: mockCacheService },
      ],
    }).compile();

    service = module.get<PermissionService>(PermissionService);
  });

  it.each([
    [WorkspaceMemberRole.ADMIN, WorkspaceMemberRole.MEMBER, true],
    [WorkspaceMemberRole.ADMIN, WorkspaceMemberRole.OWNER, false],
    [WorkspaceMemberRole.MEMBER, WorkspaceMemberRole.ADMIN, false],
    [WorkspaceMemberRole.GUEST, WorkspaceMemberRole.GUEST, true],
    [WorkspaceMemberRole.GUEST, WorkspaceMemberRole.MEMBER, false],
  ] as const)('workspace %s requiring %s yields %s', async (role, required, allowed) => {
    mockWorkspaceRepo.findOne.mockResolvedValue({ id: WORKSPACE_ID, ownerId: 'another' });
    mockWorkspaceMemberRepo.findOne.mockResolvedValue({ role });
    await expect(service.checkWorkspacePermission(USER_ID, WORKSPACE_ID, required)).resolves.toBe(allowed);
  });

  it('grants the workspace owner administrative access without a membership row', async () => {
    mockWorkspaceRepo.findOne.mockResolvedValue({ id: WORKSPACE_ID, ownerId: USER_ID });
    await expect(service.checkWorkspacePermission(USER_ID, WORKSPACE_ID, WorkspaceMemberRole.ADMIN)).resolves.toBe(true);
    expect(mockWorkspaceMemberRepo.findOne).not.toHaveBeenCalled();
  });

  // ---------------------------------------------------------------------------
  // getUserRoleForCanvas — null paths
  // ---------------------------------------------------------------------------
  describe('getUserRoleForCanvas — null paths', () => {
    it('should return null when canvas not found → NotFoundException', async () => {
      mockCanvasRepo.findOne.mockResolvedValue(null);
      await expect(service.getUserRoleForCanvas(USER_ID, CANVAS_ID)).rejects.toThrow(
        NotFoundException,
      );
    });

    it('should return null when user has no direct/team/workspace permission and canvas is private', async () => {
      mockCanvasRepo.findOne.mockResolvedValue({ ...baseCanvas });
      mockCanvasPermissionRepo.findOne.mockResolvedValue(null);
      mockCanvasPermissionRepo.findAll.mockResolvedValue([]);

      const result = await service.getUserRoleForCanvas(USER_ID, CANVAS_ID);
      expect(result).toBeNull();
    });

    it('should return VIEWER for public canvas with no explicit permission', async () => {
      mockCanvasRepo.findOne.mockResolvedValue({ ...baseCanvas, isPublic: true });
      mockCanvasPermissionRepo.findOne.mockResolvedValue(null);
      mockCanvasPermissionRepo.findAll.mockResolvedValue([]);

      const result = await service.getUserRoleForCanvas(USER_ID, CANVAS_ID);
      expect(result).toBe(CanvasPermissionRole.VIEWER);
    });

    it('checkCanvasPermission should return false when getUserRoleForCanvas returns null', async () => {
      mockCanvasRepo.findOne.mockResolvedValue({ ...baseCanvas });
      mockCanvasPermissionRepo.findOne.mockResolvedValue(null);
      mockCanvasPermissionRepo.findAll.mockResolvedValue([]);

      const result = await service.checkCanvasPermission(
        USER_ID,
        CANVAS_ID,
        CanvasPermissionRole.VIEWER,
      );
      expect(result).toBe(false);
    });
  });

  // ---------------------------------------------------------------------------
  // getUserTeamRole — null paths
  // ---------------------------------------------------------------------------
  describe('getUserTeamRole — null paths', () => {
    it('should return null when user is not a team member', async () => {
      mockTeamMemberRepo.findOne.mockResolvedValue(null);

      const result = await service.getUserTeamRole(USER_ID, TEAM_ID);
      expect(result).toBeNull();
    });

    it('should return the team role when membership exists', async () => {
      mockTeamMemberRepo.findOne.mockResolvedValue({ id: 'tm-1', role: 'admin' });

      const result = await service.getUserTeamRole(USER_ID, TEAM_ID);
      expect(result).toBe('admin');
    });
  });

  // ---------------------------------------------------------------------------
  // getUserWorkspaceRole — null paths
  // ---------------------------------------------------------------------------
  describe('getUserWorkspaceRole — null paths', () => {
    it('should throw NotFoundException when workspace not found', async () => {
      mockWorkspaceRepo.findOne.mockResolvedValue(null);

      await expect(service.getUserWorkspaceRole(USER_ID, WORKSPACE_ID)).rejects.toThrow(
        NotFoundException,
      );
    });

    it('should return OWNER for workspace owner', async () => {
      mockWorkspaceRepo.findOne.mockResolvedValue({ id: WORKSPACE_ID, ownerId: USER_ID });

      const result = await service.getUserWorkspaceRole(USER_ID, WORKSPACE_ID);
      expect(result).toBe(WorkspaceMemberRole.OWNER);
    });

    it('should return null when user is not a workspace member', async () => {
      mockWorkspaceRepo.findOne.mockResolvedValue({ id: WORKSPACE_ID, ownerId: 'other-user' });
      mockWorkspaceMemberRepo.findOne.mockResolvedValue(null);

      const result = await service.getUserWorkspaceRole(USER_ID, WORKSPACE_ID);
      expect(result).toBeNull();
    });

    it('should return member role when workspace membership exists', async () => {
      mockWorkspaceRepo.findOne.mockResolvedValue({ id: WORKSPACE_ID, ownerId: 'other-user' });
      mockWorkspaceMemberRepo.findOne.mockResolvedValue({
        id: 'wm-1',
        role: WorkspaceMemberRole.MEMBER,
      });

      const result = await service.getUserWorkspaceRole(USER_ID, WORKSPACE_ID);
      expect(result).toBe(WorkspaceMemberRole.MEMBER);
    });
  });

  // ---------------------------------------------------------------------------
  // fetchUserRoleForCanvas — workspace switch default (unknown role)
  // ---------------------------------------------------------------------------
  describe('fetchUserRoleForCanvas — workspace default role fallback', () => {
    it('should default to VIEWER for unknown workspace role', async () => {
      const loggerWarnSpy = jest.spyOn(Logger.prototype, 'warn').mockImplementation();

      mockCanvasRepo.findOne.mockResolvedValue({
        ...baseCanvas,
        folder: { workspaceId: WORKSPACE_ID },
      });
      mockCanvasPermissionRepo.findOne.mockResolvedValue(null);
      mockCanvasPermissionRepo.findAll.mockResolvedValue([]);
      mockWorkspaceMemberRepo.findOne.mockResolvedValue({
        id: 'wm-1',
        role: 'unknown_role' as WorkspaceMemberRole,
      });

      const result = await service.getUserRoleForCanvas(USER_ID, CANVAS_ID);

      expect(result).toBe(CanvasPermissionRole.VIEWER);
      // #1148 prefix-standardised wording
      expect(loggerWarnSpy).toHaveBeenCalledWith(expect.stringContaining('unknown workspace role'));

      loggerWarnSpy.mockRestore();
    });
  });

  // ---------------------------------------------------------------------------
  // fetchEffectivePermissions — workspace switch default (unknown role)
  // ---------------------------------------------------------------------------
  describe('fetchEffectivePermissions — workspace default role fallback', () => {
    it('should default to VIEWER permissions for unknown workspace role', async () => {
      const loggerWarnSpy = jest.spyOn(Logger.prototype, 'warn').mockImplementation();

      mockCanvasRepo.findOne.mockResolvedValue({
        ...baseCanvas,
        folder: { workspaceId: WORKSPACE_ID },
      });
      mockCanvasPermissionRepo.findOne.mockResolvedValue(null);
      mockCanvasPermissionRepo.findAll.mockResolvedValue([]);
      mockWorkspaceMemberRepo.findOne.mockResolvedValue({
        id: 'wm-1',
        role: 'unknown_role' as WorkspaceMemberRole,
      });

      const result = await service.getEffectivePermissions(USER_ID, CANVAS_ID);

      expect(result.canView).toBe(true);
      expect(result.canEdit).toBe(false);
      expect(result.canDelete).toBe(false);
      expect(result.canManagePermissions).toBe(false);
      expect(result.effectiveRole).toBe(CanvasPermissionRole.VIEWER);

      // #1148 prefix-standardised wording
      expect(loggerWarnSpy).toHaveBeenCalledWith(expect.stringContaining('unknown workspace role'));

      loggerWarnSpy.mockRestore();
    });
  });
});
