import { WorkspaceMember } from '../../../entities';
import { IBaseRepository } from '../../../common/database';

export interface IWorkspaceMemberRepository extends IBaseRepository<WorkspaceMember> {
  /**
   * Batch member counts per workspace (for list view).
   */
  findMemberCountsByWorkspaces(
    workspaceIds: string[],
  ): Promise<{ workspaceId: string; count: string }[]>;

  /**
   * All members of a workspace with their user relation loaded.
   */
  findMembersWithUser(workspaceId: string): Promise<WorkspaceMember[]>;
}
