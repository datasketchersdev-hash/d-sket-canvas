import { Folder } from '../../../entities';
import { IBaseRepository } from '../../../common/database';

export interface FolderQueryOptions {
  sortBy?: string | undefined;
  sortOrder?: 'ASC' | 'DESC' | undefined;
  includeArchived?: boolean | undefined;
}

export interface FolderSearchOptions extends FolderQueryOptions {
  q?: string | undefined;
  skip: number;
  limit: number;
}

export interface IFolderRepository extends IBaseRepository<Folder> {
  /** All folders in a workspace, ordered by sortOrder (for tree building). */
  findByWorkspaceOrdered(workspaceId: string, includeArchived: boolean): Promise<Folder[]>;

  /** Direct children of a parent folder. */
  findChildrenByParent(parentId: string, options: FolderQueryOptions): Promise<Folder[]>;

  /** Root-level folders in a workspace (parentId IS NULL). */
  findRootFoldersByWorkspace(workspaceId: string, options: FolderQueryOptions): Promise<Folder[]>;

  /** Descendants via materialized path LIKE pattern. */
  findByPathPattern(pattern: string): Promise<Folder[]>;

  /** MAX(sortOrder) in a given location (workspace + parentId). Returns -1 if none. */
  findMaxSortOrder(workspaceId: string, parentId: string | null): Promise<number>;

  /** Bulk UPDATE path using REPLACE(path, oldPath, newPath) for descendants. */
  updateDescendantPaths(oldPath: string, newPath: string): Promise<void>;

  /** Move direct children to a new parent when a folder is deleted (soft delete). */
  updateChildrenOnDelete(
    folderId: string,
    newParentId: string | null,
    newPath: string,
  ): Promise<void>;

  /** Paginated ILIKE search in a workspace. */
  searchFolders(workspaceId: string, options: FolderSearchOptions): Promise<[Folder[], number]>;

  /** Fetch only id + workspaceId for a single folder (used by guards). */
  findWithWorkspaceId(folderId: string): Promise<Pick<Folder, 'id' | 'workspaceId'> | null>;

  /** Check workspace membership via workspace_members join table. */
  isWorkspaceMember(workspaceId: string, userId: string): Promise<boolean>;
}
