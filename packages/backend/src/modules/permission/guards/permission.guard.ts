import {
  Injectable,
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  NotFoundException,
  Logger,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { PermissionService } from '../permission.service';
import {
  PERMISSION_METADATA_KEY,
  PermissionMetadata,
  PermissionResource,
} from '../decorators/require-permission.decorator';
import { User, CanvasPermissionRole, WorkspaceMemberRole, TeamMemberRole } from '../../../entities';

/**
 * Permission Guard
 *
 * Guards routes based on @RequirePermission decorator.
 * Checks user's permission against the specified resource and role.
 */
@Injectable()
export class PermissionGuard implements CanActivate {
  private readonly logger = new Logger(PermissionGuard.name);

  constructor(
    private readonly reflector: Reflector,
    private readonly permissionService: PermissionService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const permissionMetadata = this.reflector.getAllAndOverride<PermissionMetadata | undefined>(
      PERMISSION_METADATA_KEY,
      [context.getHandler(), context.getClass()],
    );

    // If no permission metadata, allow access (no permission required)
    if (!permissionMetadata) {
      return true;
    }

    const request = context.switchToHttp().getRequest();
    const user = request.user as User | undefined;

    if (!user) {
      throw new ForbiddenException('Authentication required');
    }

    const { resource, role, paramName } = permissionMetadata;
    const resourceId = this.extractResourceId(request, paramName);

    if (!resourceId) {
      throw new NotFoundException(`${this.capitalizeFirst(resource)} ID is required`);
    }

    const hasPermission = await this.checkPermission(user.id, resource, resourceId, role);

    if (!hasPermission) {
      this.logger.warn(
        `[permission] access denied: userId=${user.id} resource=${resource} resourceId=${resourceId} requiredRole=${role}`,
      );
      throw new ForbiddenException(
        `You do not have permission to perform this action. Required role: ${role}`,
      );
    }

    // Attach permission info to request for later use
    request.permissionContext = {
      resource,
      resourceId,
      requiredRole: role,
      userId: user.id,
    };

    return true;
  }

  /**
   * Extract resource ID from request params or body
   */
  private extractResourceId(
    request: { params?: Record<string, string>; body?: Record<string, string> },
    paramName: string | undefined,
  ): string | undefined {
    if (!paramName) {
      return undefined;
    }

    // Check params first
    if (request.params && request.params[paramName]) {
      return request.params[paramName];
    }

    // Check body as fallback
    if (request.body && request.body[paramName]) {
      return request.body[paramName];
    }

    return undefined;
  }

  /**
   * Check permission based on resource type
   */
  private async checkPermission(
    userId: string,
    resource: PermissionResource,
    resourceId: string,
    role: CanvasPermissionRole | WorkspaceMemberRole | TeamMemberRole,
  ): Promise<boolean> {
    switch (resource) {
      case 'canvas':
        return this.permissionService.checkCanvasPermission(
          userId,
          resourceId,
          role as CanvasPermissionRole,
        );
      case 'workspace':
        return this.permissionService.checkWorkspacePermission(
          userId,
          resourceId,
          role as WorkspaceMemberRole,
        );
      case 'team':
        return this.permissionService.checkTeamPermission(
          userId,
          resourceId,
          role as TeamMemberRole,
        );
      default:
        this.logger.error(
          `[permission] unknown resource type: resource=${resource} userId=${userId}`,
        );
        return false;
    }
  }

  /**
   * Capitalize the first letter of a string
   */
  private capitalizeFirst(str: string): string {
    return str.charAt(0).toUpperCase() + str.slice(1);
  }
}

/**
 * Canvas Permission Guard
 *
 * A simplified guard for canvas-specific permission checks.
 * Requires the canvas ID to be in the route params as :id or :canvasId
 */
@Injectable()
export class CanvasPermissionGuard implements CanActivate {
  private readonly logger = new Logger(CanvasPermissionGuard.name);

  constructor(private readonly permissionService: PermissionService) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest();
    const user = request.user as User | undefined;

    if (!user) {
      throw new ForbiddenException('Authentication required');
    }

    const canvasId = request.params?.id || request.params?.canvasId || request.body?.canvasId;

    if (!canvasId) {
      throw new NotFoundException('Canvas ID is required');
    }

    // Default check for viewer access
    const hasPermission = await this.permissionService.checkCanvasPermission(
      user.id,
      canvasId,
      CanvasPermissionRole.VIEWER,
    );

    if (!hasPermission) {
      throw new ForbiddenException('You do not have permission to access this canvas');
    }

    // Attach effective permissions to request
    const permissions = await this.permissionService.getEffectivePermissions(user.id, canvasId);
    request.canvasPermissions = permissions;

    return true;
  }
}

/**
 * Workspace Permission Guard
 *
 * A simplified guard for workspace-specific permission checks.
 */
@Injectable()
export class WorkspacePermissionGuard implements CanActivate {
  private readonly logger = new Logger(WorkspacePermissionGuard.name);

  constructor(private readonly permissionService: PermissionService) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest();
    const user = request.user as User | undefined;

    if (!user) {
      throw new ForbiddenException('Authentication required');
    }

    const workspaceId =
      request.params?.workspaceId || request.params?.id || request.body?.workspaceId;

    if (!workspaceId) {
      throw new NotFoundException('Workspace ID is required');
    }

    // Default check for guest access (lowest level)
    const hasPermission = await this.permissionService.checkWorkspacePermission(
      user.id,
      workspaceId,
      WorkspaceMemberRole.GUEST,
    );

    if (!hasPermission) {
      throw new ForbiddenException('You do not have permission to access this workspace');
    }

    // Attach workspace role to request
    // getUserWorkspaceRole may return null in race conditions (member deleted between checks)
    // — treat as safe: hasPermission already passed, workspaceRole is optional context
    const role = await this.permissionService.getUserWorkspaceRole(user.id, workspaceId);
    if (role === null) {
      this.logger.warn(
        `[permission] getUserWorkspaceRole race: userId=${user.id} workspaceId=${workspaceId} (permission check passed but role lookup returned null)`,
      );
    }
    request.workspaceRole = role;

    return true;
  }
}
