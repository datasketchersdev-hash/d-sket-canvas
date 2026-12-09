import { Team } from '../../../entities/team.entity';
import { User } from '../../../entities/user.entity';
import { IBaseRepository } from '../../../common/database';
import { DeepPartial } from 'typeorm';

export interface TeamDetailResult {
  team: Team;
  ownerUser: User | null;
  memberCount: number;
}

export interface ITeamRepository extends IBaseRepository<Team> {
  /**
   * Persist an already-fetched entity.
   */
  save(entity: Team): Promise<Team>;

  /**
   * Remove an entity by reference (hard delete).
   */
  remove(entity: Team): Promise<void>;

  /**
   * Fetch a team with owner user and member count in a single query.
   */
  findWithOwnerAndCount(teamId: string): Promise<TeamDetailResult | null>;
}
