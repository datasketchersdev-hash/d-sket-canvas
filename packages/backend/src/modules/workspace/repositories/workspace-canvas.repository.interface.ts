import { Canvas } from '../../../entities';
import { IBaseRepository } from '../../../common/database';

export interface IWorkspaceCanvasRepository extends IBaseRepository<Canvas> {
  /**
   * Count active canvases in a workspace (via folder.workspaceId join).
   */
  countByWorkspace(workspaceId: string): Promise<number>;

  /**
   * Batch canvas counts per workspace (for list view).
   */
  findCanvasCountsByWorkspaces(
    workspaceIds: string[],
  ): Promise<{ workspaceId: string; count: string }[]>;
}
