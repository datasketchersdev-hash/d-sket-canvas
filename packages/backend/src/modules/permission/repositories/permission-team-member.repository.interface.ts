import { TeamMember } from '../../../entities/team-member.entity';
import { IBaseRepository } from '../../../common/database';

export interface IPermissionTeamMemberRepository extends IBaseRepository<TeamMember> {
  /**
   * Find all team memberships for a user in a set of teams.
   * Used for batch team-permission resolution to avoid N+1.
   */
  findUserMembershipsInTeams(userId: string, teamIds: string[]): Promise<{ id: string; teamId: string }[]>;
}
