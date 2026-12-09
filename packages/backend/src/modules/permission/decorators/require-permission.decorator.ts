import { CustomDecorator, SetMetadata } from '@nestjs/common';
import { CanvasPermissionRole, WorkspaceMemberRole, TeamMemberRole } from '../../../entities';

/**
 * Permission resource types
 */
export type PermissionResource = 'canvas' | 'workspace' | 'team';

/**
 * Permission role types
 */
export type PermissionRole = CanvasPermissionRole | WorkspaceMemberRole | TeamMemberRole;

/**
 * Permission metadata key
 */
export const PERMISSION_METADATA_KEY = 'required_permission';

/**
 * Permission metadata
 */
export interface PermissionMetadata {
  resource: PermissionResource;
  role: PermissionRole;
  paramName?: string;
}

/**
 * Require Permission Decorator
 *
 * Apply this decorator to controller methods to require specific permissions.
 * Must be used with the PermissionGuard.
 *
 * @param resource - The resource type ('canvas', 'workspace', 'team')
 * @param role - The minimum required role
 * @param paramName - Optional parameter name for the resource ID (defaults to 'id' for canvas, 'workspaceId' for workspace, 'teamId' for team)
 *
 * @example
 * ```typescript
 * @RequirePermission('canvas', CanvasPermissionRole.EDITOR)
 * @Patch(':id')
 * async updateCanvas(@Param('id') id: string) {}
 *
 * @RequirePermission('workspace', WorkspaceMemberRole.ADMIN, 'wsId')
 * @Post('workspaces/:wsId/teams')
 * async createTeam(@Param('wsId') wsId: string) {}
 * ```
 */
export const RequirePermission = (
  resource: PermissionResource,
  role: PermissionRole,
  paramName?: string,
): CustomDecorator<string> => {
  const defaultParamNames: Record<PermissionResource, string> = {
    canvas: 'id',
    workspace: 'workspaceId',
    team: 'teamId',
  };

  return SetMetadata<string, PermissionMetadata>(PERMISSION_METADATA_KEY, {
    resource,
    role,
    paramName: paramName ?? defaultParamNames[resource],
  });
};

/**
 * Require Canvas Permission Decorator (shorthand)
 */
export const RequireCanvasPermission = (
  role: CanvasPermissionRole,
  paramName = 'id',
): CustomDecorator<string> => RequirePermission('canvas', role, paramName);

/**
 * Require Workspace Permission Decorator (shorthand)
 */
export const RequireWorkspacePermission = (
  role: WorkspaceMemberRole,
  paramName = 'workspaceId',
): CustomDecorator<string> => RequirePermission('workspace', role, paramName);

/**
 * Require Team Permission Decorator (shorthand)
 */
export const RequireTeamPermission = (
  role: TeamMemberRole,
  paramName = 'teamId',
): CustomDecorator<string> => RequirePermission('team', role, paramName);
