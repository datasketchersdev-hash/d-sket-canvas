import { Injectable, Logger, Inject, NotFoundException } from '@nestjs/common';
import {
  Canvas,
  CanvasStatus,
  Workspace,
  CanvasPermission,
  CanvasPermissionRole,
  WorkspaceMember,
  WorkspaceMemberRole,
  TeamMember,
  TeamMemberRole,
} from '../../entities';
import { CacheService } from '../../common/cache';
import { CacheKey, CACHE_NAMESPACES } from '../../common/config/cache.config';
import {
  PERMISSION_CANVAS_REPOSITORY,
  PERMISSION_WORKSPACE_REPOSITORY,
  PERMISSION_CANVAS_PERMISSION_REPOSITORY,
  PERMISSION_WORKSPACE_MEMBER_REPOSITORY,
  PERMISSION_TEAM_MEMBER_REPOSITORY,
  IPermissionCanvasRepository,
  IPermissionWorkspaceRepository,
  IPermissionCanvasPermissionRepository,
  IPermissionWorkspaceMemberRepository,
  IPermissionTeamMemberRepository,
} from './repositories';

/**
 * Permission set for a user on a canvas
 */
export interface PermissionSet {
  canView: boolean;
  canComment: boolean;
  canEdit: boolean;
  canDelete: boolean;
  canShare: boolean;
  canManagePermissions: boolean;
  effectiveRole: CanvasPermissionRole | null;
  source: 'owner' | 'direct' | 'team' | 'workspace' | 'public' | null;
}

/**
 * Role hierarchy levels for comparison
 */
const CANVAS_ROLE_HIERARCHY: Record<CanvasPermissionRole, number> = {
  [CanvasPermissionRole.OWNER]: 4,
  [CanvasPermissionRole.EDITOR]: 3,
  [CanvasPermissionRole.COMMENTER]: 2,
  [CanvasPermissionRole.VIEWER]: 1,
};

const WORKSPACE_ROLE_HIERARCHY: Record<WorkspaceMemberRole, number> = {
  [WorkspaceMemberRole.OWNER]: 4,
  [WorkspaceMemberRole.ADMIN]: 3,
  [WorkspaceMemberRole.MEMBER]: 2,
  [WorkspaceMemberRole.GUEST]: 1,
};

const TEAM_ROLE_HIERARCHY: Record<TeamMemberRole, number> = {
  [TeamMemberRole.OWNER]: 3,
  [TeamMemberRole.ADMIN]: 2,
  [TeamMemberRole.MEMBER]: 1,
};

/**
 * Permission Service
 *
 * Handles RBAC permission checks for canvases and workspaces.
 * Supports role inheritance: workspace owner > team admin > canvas editor
 */
@Injectable()
export class PermissionService {
  private readonly logger = new Logger(PermissionService.name);

  constructor(
    @Inject(PERMISSION_CANVAS_REPOSITORY)
    private readonly canvasRepository: IPermissionCanvasRepository,
    @Inject(PERMISSION_WORKSPACE_REPOSITORY)
    private readonly workspaceRepository: IPermissionWorkspaceRepository,
    @Inject(PERMISSION_CANVAS_PERMISSION_REPOSITORY)
    private readonly canvasPermissionRepository: IPermissionCanvasPermissionRepository,
    @Inject(PERMISSION_WORKSPACE_MEMBER_REPOSITORY)
    private readonly workspaceMemberRepository: IPermissionWorkspaceMemberRepository,
    @Inject(PERMISSION_TEAM_MEMBER_REPOSITORY)
    private readonly teamMemberRepository: IPermissionTeamMemberRepository,
    private readonly cacheService: CacheService,
  ) {}

  private isActiveGrant(grant: Pick<CanvasPermission, 'expiresAt'>): boolean {
    return grant.expiresAt == null || new Date(grant.expiresAt).getTime() > Date.now();
  }

  /**
   * Check if a user has the required role on a canvas
   * @param userId - User ID
   * @param canvasId - Canvas ID
   * @param requiredRole - Minimum required role
   * @returns Boolean indicating if user has permission
   */
  async checkCanvasPermission(
    userId: string,
    canvasId: string,
    requiredRole: CanvasPermissionRole,
  ): Promise<boolean> {
    const effectiveRole = await this.getUserRoleForCanvas(userId, canvasId);
    if (!effectiveRole) {
      return false;
    }

    const requiredLevel = CANVAS_ROLE_HIERARCHY[requiredRole];
    const userLevel = CANVAS_ROLE_HIERARCHY[effectiveRole];

    return userLevel >= requiredLevel;
  }

  /**
   * Check if a user has the required role on a workspace
   * @param userId - User ID
   * @param workspaceId - Workspace ID
   * @param requiredRole - Minimum required role
   * @returns Boolean indicating if user has permission
   */
  async checkWorkspacePermission(
    userId: string,
    workspaceId: string,
    requiredRole: WorkspaceMemberRole,
  ): Promise<boolean> {
    const workspace = await this.workspaceRepository.findOne({
      where: { id: workspaceId },
      select: { id: true, ownerId: true },
    });

    if (!workspace) {
      throw new NotFoundException(`Workspace ${workspaceId} not found`);
    }

    // Check if user is workspace owner
    if (workspace.ownerId === userId) {
      return true;
    }

    // Check workspace membership
    const membership = await this.workspaceMemberRepository.findOne({
      where: { workspaceId, userId },
      select: { id: true, role: true },
    });

    if (!membership) {
      return false;
    }

    const requiredLevel = WORKSPACE_ROLE_HIERARCHY[requiredRole];
    const userLevel = WORKSPACE_ROLE_HIERARCHY[membership.role];

    return userLevel >= requiredLevel;
  }

  /**
   * Get a user's effective role for a canvas (fresh authorization)
   * Checks in order: canvas owner, direct permission, team permission, workspace membership
   * @param userId - User ID
   * @param canvasId - Canvas ID
   * @returns The user's effective role or null if no access
   */
  async getUserRoleForCanvas(
    userId: string,
    canvasId: string,
  ): Promise<CanvasPermissionRole | null> {
    // Authorization must reflect expiry/revocation immediately, even with warm caches.
    return this.fetchUserRoleForCanvas(userId, canvasId);
  }

  /**
   * Internal method to fetch user role for canvas
   */
  private async fetchUserRoleForCanvas(
    userId: string,
    canvasId: string,
  ): Promise<CanvasPermissionRole | null> {
    // #83: Combined query — canvas + direct permission in one round-trip
    const canvas = await this.canvasRepository.findOne({
      where: { id: canvasId },
      select: { id: true, ownerId: true, isPublic: true, folderId: true, status: true },
      relations: ['folder'],
    });

    if (!canvas) {
      throw new NotFoundException(`Canvas ${canvasId} not found`);
    }

    if (canvas.ownerId === userId) {
      return CanvasPermissionRole.OWNER;
    }

    if (canvas.status === CanvasStatus.DELETED) return null;

    // Fetch all canvas permissions in one query (direct + team)
    const allPermissions = await this.canvasPermissionRepository.findAll({
      where: { canvasId },
      select: { id: true, userId: true, teamId: true, role: true, expiresAt: true },
    });

    // 2. Check direct permission from the batch
    const directPermission = allPermissions.find(p => p.userId === userId && this.isActiveGrant(p));
    if (directPermission) {
      return directPermission.role;
    }

    // 3. Check team permissions from the same batch
    const teamPermissions = allPermissions.filter(p => p.teamId && this.isActiveGrant(p));

    if (teamPermissions.length > 0) {
      const teamIds = teamPermissions.filter(p => p.teamId).map(p => p.teamId as string);

      if (teamIds.length > 0) {
        const userTeamMemberships = await this.teamMemberRepository.findUserMembershipsInTeams(userId, teamIds);

        const userTeamIds = new Set(userTeamMemberships.map(m => m.teamId));
        let highestTeamRole: CanvasPermissionRole | null = null;

        for (const perm of teamPermissions) {
          if (this.isActiveGrant(perm) && perm.teamId && userTeamIds.has(perm.teamId)) {
            if (
              !highestTeamRole ||
              CANVAS_ROLE_HIERARCHY[perm.role] > CANVAS_ROLE_HIERARCHY[highestTeamRole]
            ) {
              highestTeamRole = perm.role;
            }
          }
        }

        if (highestTeamRole) {
          return highestTeamRole;
        }
      }
    }

    // 4. Check workspace membership (via folder)
    if (canvas.folder?.workspaceId) {
      const workspaceMembership = await this.workspaceMemberRepository.findOne({
        where: { workspaceId: canvas.folder.workspaceId, userId },
        select: { id: true, role: true },
      });

      if (workspaceMembership) {
        // Map workspace role to canvas role
        switch (workspaceMembership.role) {
          case WorkspaceMemberRole.OWNER:
          case WorkspaceMemberRole.ADMIN:
            return CanvasPermissionRole.EDITOR;
          case WorkspaceMemberRole.MEMBER:
            return CanvasPermissionRole.EDITOR;
          case WorkspaceMemberRole.GUEST:
            return CanvasPermissionRole.VIEWER;
          default:
            // Defensive: unknown role → minimum viewer access
            this.logger.warn(
              `[permission] unknown workspace role: role='${workspaceMembership.role}' userId=${userId} → fallback=VIEWER`,
            );
            return CanvasPermissionRole.VIEWER;
        }
      }
    }

    // 5. Check if canvas is public
    if (canvas.isPublic) {
      return CanvasPermissionRole.VIEWER;
    }

    return null;
  }

  /**
   * Get the complete permission set for a user on a canvas (fresh authorization)
   * @param userId - User ID
   * @param canvasId - Canvas ID
   * @returns Complete permission set
   */
  async getEffectivePermissions(userId: string, canvasId: string): Promise<PermissionSet> {
    return this.fetchEffectivePermissions(userId, canvasId);
  }

  /**
   * Internal method to fetch effective permissions
   */
  private async fetchEffectivePermissions(
    userId: string,
    canvasId: string,
  ): Promise<PermissionSet> {
    const canvas = await this.canvasRepository.findOne({
      where: { id: canvasId },
      select: { id: true, ownerId: true, isPublic: true, folderId: true, status: true },
      relations: ['folder'],
    });

    if (!canvas) {
      throw new NotFoundException(`Canvas ${canvasId} not found`);
    }

    // Check if user is canvas owner
    if (canvas.ownerId === userId) {
      return {
        canView: true,
        canComment: true,
        canEdit: true,
        canDelete: true,
        canShare: true,
        canManagePermissions: true,
        effectiveRole: CanvasPermissionRole.OWNER,
        source: 'owner',
      };
    }

    if (canvas.status === CanvasStatus.DELETED) {
      return this.roleToPermissionSet(null, null);
    }

    // Check direct permission
    const directPermission = await this.canvasPermissionRepository.findOne({
      where: { canvasId, userId },
      select: { id: true, role: true, expiresAt: true },
    });

    if (directPermission && this.isActiveGrant(directPermission)) {
      return this.roleToPermissionSet(directPermission.role, 'direct');
    }

    // Check team permissions (batch query to avoid N+1)
    const teamPermissions = await this.canvasPermissionRepository.findAll({
      where: { canvasId },
      select: { id: true, teamId: true, role: true, expiresAt: true },
    });

    if (teamPermissions.length > 0) {
      const teamIds = teamPermissions.filter(p => p.teamId).map(p => p.teamId as string);

      if (teamIds.length > 0) {
        const userTeamMemberships = await this.teamMemberRepository.findUserMembershipsInTeams(userId, teamIds);

        const userTeamIds = new Set(userTeamMemberships.map(m => m.teamId));
        let highestTeamRole: CanvasPermissionRole | null = null;

        for (const perm of teamPermissions) {
          if (this.isActiveGrant(perm) && perm.teamId && userTeamIds.has(perm.teamId)) {
            if (
              !highestTeamRole ||
              CANVAS_ROLE_HIERARCHY[perm.role] > CANVAS_ROLE_HIERARCHY[highestTeamRole]
            ) {
              highestTeamRole = perm.role;
            }
          }
        }

        if (highestTeamRole) {
          return this.roleToPermissionSet(highestTeamRole, 'team');
        }
      }
    }

    // Check workspace membership
    if (canvas.folder?.workspaceId) {
      const workspaceMembership = await this.workspaceMemberRepository.findOne({
        where: { workspaceId: canvas.folder.workspaceId, userId },
        select: { id: true, role: true },
      });

      if (workspaceMembership) {
        let canvasRole: CanvasPermissionRole;
        switch (workspaceMembership.role) {
          case WorkspaceMemberRole.OWNER:
          case WorkspaceMemberRole.ADMIN:
            canvasRole = CanvasPermissionRole.EDITOR;
            break;
          case WorkspaceMemberRole.MEMBER:
            canvasRole = CanvasPermissionRole.EDITOR;
            break;
          case WorkspaceMemberRole.GUEST:
            canvasRole = CanvasPermissionRole.VIEWER;
            break;
          default:
            // Defensive: unknown role → minimum viewer access
            this.logger.warn(
              `[permission] unknown workspace role: role='${workspaceMembership.role}' userId=${userId} → fallback=VIEWER`,
            );
            canvasRole = CanvasPermissionRole.VIEWER;
        }
        return this.roleToPermissionSet(canvasRole, 'workspace');
      }
    }

    // Check if canvas is public
    if (canvas.isPublic) {
      return this.roleToPermissionSet(CanvasPermissionRole.VIEWER, 'public');
    }

    return this.createEmptyPermissionSet();
  }

  /**
   * Check if user has at least the required team role
   */
  async checkTeamPermission(
    userId: string,
    teamId: string,
    requiredRole: TeamMemberRole,
  ): Promise<boolean> {
    const membership = await this.teamMemberRepository.findOne({
      where: { teamId, userId },
      select: { id: true, role: true },
    });

    if (!membership) {
      return false;
    }

    const requiredLevel = TEAM_ROLE_HIERARCHY[requiredRole];
    const userLevel = TEAM_ROLE_HIERARCHY[membership.role];

    return userLevel >= requiredLevel;
  }

  /**
   * Get user's role in a team
   */
  async getUserTeamRole(userId: string, teamId: string): Promise<TeamMemberRole | null> {
    const membership = await this.teamMemberRepository.findOne({
      where: { teamId, userId },
      select: { id: true, role: true },
    });

    return membership?.role ?? null;
  }

  /**
   * Get user's role in a workspace
   */
  async getUserWorkspaceRole(
    userId: string,
    workspaceId: string,
  ): Promise<WorkspaceMemberRole | null> {
    const workspace = await this.workspaceRepository.findOne({
      where: { id: workspaceId },
      select: { id: true, ownerId: true },
    });

    if (!workspace) {
      throw new NotFoundException(`Workspace ${workspaceId} not found`);
    }

    if (workspace.ownerId === userId) {
      return WorkspaceMemberRole.OWNER;
    }

    const membership = await this.workspaceMemberRepository.findOne({
      where: { workspaceId, userId },
      select: { id: true, role: true },
    });

    return membership?.role ?? null;
  }

  /**
   * Convert a role to a permission set
   */
  private roleToPermissionSet(
    role: CanvasPermissionRole | null,
    source: PermissionSet['source'],
  ): PermissionSet {
    switch (role) {
      case CanvasPermissionRole.OWNER:
        return {
          canView: true,
          canComment: true,
          canEdit: true,
          canDelete: true,
          canShare: true,
          canManagePermissions: true,
          effectiveRole: role,
          source,
        };
      case CanvasPermissionRole.EDITOR:
        return {
          canView: true,
          canComment: true,
          canEdit: true,
          canDelete: false,
          canShare: true,
          canManagePermissions: false,
          effectiveRole: role,
          source,
        };
      case CanvasPermissionRole.COMMENTER:
        return {
          canView: true,
          canComment: true,
          canEdit: false,
          canDelete: false,
          canShare: false,
          canManagePermissions: false,
          effectiveRole: role,
          source,
        };
      case CanvasPermissionRole.VIEWER:
        return {
          canView: true,
          canComment: false,
          canEdit: false,
          canDelete: false,
          canShare: false,
          canManagePermissions: false,
          effectiveRole: role,
          source,
        };
      default:
        return this.createEmptyPermissionSet();
    }
  }

  /**
   * Create an empty permission set
   */
  private createEmptyPermissionSet(): PermissionSet {
    return {
      canView: false,
      canComment: false,
      canEdit: false,
      canDelete: false,
      canShare: false,
      canManagePermissions: false,
      effectiveRole: null,
      source: null,
    };
  }

  /**
   * Invalidate permission cache for a canvas
   * @param canvasId - Canvas ID
   * @param userId - User ID (optional, invalidates all users if not provided)
   */
  async invalidateCanvasPermissionCache(canvasId: string, userId?: string): Promise<void> {
    if (userId) {
      await Promise.all([
        this.cacheService.del(CacheKey.permission.canvas(canvasId, userId)),
        this.cacheService.del(`${CacheKey.permission.canvas(canvasId, userId)}:effective`),
      ]);
    } else {
      // Invalidate all users for this canvas
      await this.cacheService.delByPattern(`${CACHE_NAMESPACES.PERMISSION_CANVAS}:${canvasId}:*`);
    }
  }

  /**
   * Invalidate permission cache for a user
   * @param userId - User ID
   */
  async invalidateUserPermissionCache(userId: string): Promise<void> {
    await this.cacheService.delByPattern(`*:${userId}*`);
  }

  /**
   * Invalidate team permission cache
   * @param teamId - Team ID
   */
  async invalidateTeamPermissionCache(teamId: string): Promise<void> {
    await this.cacheService.delByPattern(`${CACHE_NAMESPACES.PERMISSION_TEAM}:${teamId}:*`);
  }
}
