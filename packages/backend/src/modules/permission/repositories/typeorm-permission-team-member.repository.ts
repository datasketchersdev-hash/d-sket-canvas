import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { TeamMember } from '../../../entities/team-member.entity';
import { TypeOrmBaseRepository } from '../../../common/database';
import { IPermissionTeamMemberRepository } from './permission-team-member.repository.interface';

@Injectable()
export class TypeOrmPermissionTeamMemberRepository
  extends TypeOrmBaseRepository<TeamMember>
  implements IPermissionTeamMemberRepository
{
  constructor(
    @InjectRepository(TeamMember)
    repo: Repository<TeamMember>,
  ) {
    super(repo);
  }

  async findUserMembershipsInTeams(
    userId: string,
    teamIds: string[],
  ): Promise<{ id: string; teamId: string }[]> {
    return this.repo
      .createQueryBuilder('tm')
      .select(['tm.id', 'tm.teamId'])
      .where('tm.teamId IN (:...teamIds)', { teamIds })
      .andWhere('tm.userId = :userId', { userId })
      .getMany() as unknown as { id: string; teamId: string }[];
  }
}
