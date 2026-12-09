import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { TeamMember } from '../../../entities/team-member.entity';
import { TypeOrmBaseRepository } from '../../../common/database';
import { ITeamMemberRepository, TeamMemberCount } from './team-member.repository.interface';

@Injectable()
export class TypeOrmTeamMemberRepository
  extends TypeOrmBaseRepository<TeamMember>
  implements ITeamMemberRepository
{
  constructor(
    @InjectRepository(TeamMember)
    repo: Repository<TeamMember>,
  ) {
    super(repo);
  }

  save(entity: TeamMember): Promise<TeamMember> {
    return this.repo.save(entity);
  }

  async remove(entity: TeamMember): Promise<void> {
    await this.repo.remove(entity);
  }

  async getMemberCountsForTeams(teamIds: string[]): Promise<TeamMemberCount[]> {
    return this.repo
      .createQueryBuilder('member')
      .select('member.teamId', 'teamId')
      .addSelect('COUNT(member.id)', 'count')
      .where('member.teamId IN (:...teamIds)', { teamIds })
      .groupBy('member.teamId')
      .getRawMany<TeamMemberCount>();
  }
}
