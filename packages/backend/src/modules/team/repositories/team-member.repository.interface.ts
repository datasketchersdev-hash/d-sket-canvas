import { TeamMember, TeamMemberRole } from '../../../entities/team-member.entity';
import { IBaseRepository } from '../../../common/database';

export interface TeamMemberCount {
  teamId: string;
  count: string;
}

export interface ITeamMemberRepository extends IBaseRepository<TeamMember> {
  /**
   * Persist an already-fetched entity.
   */
  save(entity: TeamMember): Promise<TeamMember>;

  /**
   * Remove an entity by reference (hard delete).
   */
  remove(entity: TeamMember): Promise<void>;

  /**
   * Batch-count members per team to avoid N+1.
   */
  getMemberCountsForTeams(teamIds: string[]): Promise<TeamMemberCount[]>;
}
