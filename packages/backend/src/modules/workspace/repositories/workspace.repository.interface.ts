import { Workspace } from '../../../entities';
import { IBaseRepository } from '../../../common/database';

export interface WorkspaceQueryOptions {
  userId: string;
  page: number;
  limit: number;
  sortBy?: string | undefined;
  sortOrder?: string | undefined;
  search?: string | undefined;
}

export interface IWorkspaceRepository extends IBaseRepository<Workspace> {
  /**
   * Workspaces where the user is owner or member, with pagination and optional search.
   */
  findUserWorkspacesWithCount(options: WorkspaceQueryOptions): Promise<[Workspace[], number]>;
}
