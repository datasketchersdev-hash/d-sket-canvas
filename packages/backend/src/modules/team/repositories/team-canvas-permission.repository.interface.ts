import { CanvasPermission } from '../../../entities/canvas-permission.entity';
import { IBaseRepository } from '../../../common/database';

export interface ITeamCanvasPermissionRepository extends IBaseRepository<CanvasPermission> {
  /**
   * Find all permissions for a team, returning only canvasId.
   */
  findCanvasIdsByTeam(teamId: string): Promise<{ canvasId: string }[]>;

  /**
   * Delete individual user permissions on a set of canvases (used after team member removal).
   */
  deleteUserPermissionsOnCanvases(userId: string, canvasIds: string[]): Promise<void>;
}
