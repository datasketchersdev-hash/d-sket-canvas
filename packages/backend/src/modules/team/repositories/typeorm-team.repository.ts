import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Team } from '../../../entities/team.entity';
import { TeamMember, TeamMemberRole } from '../../../entities/team-member.entity';
import { User } from '../../../entities/user.entity';
import { TypeOrmBaseRepository } from '../../../common/database';
import { ITeamRepository, TeamDetailResult } from './team.repository.interface';

@Injectable()
export class TypeOrmTeamRepository
  extends TypeOrmBaseRepository<Team>
  implements ITeamRepository
{
  constructor(
    @InjectRepository(Team)
    repo: Repository<Team>,
  ) {
    super(repo);
  }

  save(entity: Team): Promise<Team> {
    return this.repo.save(entity);
  }

  async remove(entity: Team): Promise<void> {
    await this.repo.remove(entity);
  }

  async findWithOwnerAndCount(teamId: string): Promise<TeamDetailResult | null> {
    const result = await this.repo
      .createQueryBuilder('team')
      .leftJoinAndMapOne(
        'team._ownerMember',
        TeamMember,
        'ownerMember',
        'ownerMember.teamId = team.id AND ownerMember.role = :ownerRole',
        { ownerRole: TeamMemberRole.OWNER },
      )
      .leftJoinAndMapOne('team._ownerUser', User, 'ownerUser', 'ownerUser.id = ownerMember.userId')
      .loadRelationCountAndMap('team._memberCount', 'team.members')
      .where('team.id = :teamId', { teamId })
      .getOne();

    if (!result) return null;

    const mapped = result as typeof result & { _ownerUser?: User; _memberCount?: number };
    return {
      team: result,
      ownerUser: mapped._ownerUser ?? null,
      memberCount: mapped._memberCount ?? 0,
    };
  }
}
