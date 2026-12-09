import { Canvas } from '../../../entities';
import { IBaseRepository } from '../../../common/database';

export interface IFolderCanvasRepository extends IBaseRepository<Canvas> {
  /**
   * Root-level active canvases scoped to a workspace via membership subquery.
   * (Canvas has no workspaceId column — ownership is inferred from workspace_members.)
   */
  findRootCanvasesByWorkspace(workspaceId: string): Promise<Canvas[]>;

  /**
   * Bulk update folderId for all canvases in a folder (used when soft-deleting a folder).
   */
  updateFolderIdByFolder(folderId: string, newFolderId: string | null): Promise<void>;

  /**
   * Mark all canvases in a set of folders as DELETED (used in hard delete).
   */
  markDeletedByFolders(folderIds: string[]): Promise<void>;
}
