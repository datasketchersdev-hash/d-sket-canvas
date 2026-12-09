import { TeamMember } from '../../../entities/team-member.entity';
import { IBaseRepository } from '../../../common/database';

export interface IInvitationTeamMemberRepository extends IBaseRepository<TeamMember> {}
