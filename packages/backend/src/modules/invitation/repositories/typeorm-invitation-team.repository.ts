import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Team } from '../../../entities/team.entity';
import { TypeOrmBaseRepository } from '../../../common/database';
import { IInvitationTeamRepository } from './invitation-team.repository.interface';

@Injectable()
export class TypeOrmInvitationTeamRepository
  extends TypeOrmBaseRepository<Team>
  implements IInvitationTeamRepository
{
  constructor(
    @InjectRepository(Team)
    repo: Repository<Team>,
  ) {
    super(repo);
  }
}
