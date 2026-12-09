import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { TeamMember } from '../../../entities/team-member.entity';
import { TypeOrmBaseRepository } from '../../../common/database';
import { IInvitationTeamMemberRepository } from './invitation-team-member.repository.interface';

@Injectable()
export class TypeOrmInvitationTeamMemberRepository
  extends TypeOrmBaseRepository<TeamMember>
  implements IInvitationTeamMemberRepository
{
  constructor(
    @InjectRepository(TeamMember)
    repo: Repository<TeamMember>,
  ) {
    super(repo);
  }
}
