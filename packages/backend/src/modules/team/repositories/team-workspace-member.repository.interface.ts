import { WorkspaceMember } from '../../../entities/workspace-member.entity';
import { IBaseRepository } from '../../../common/database';

export interface ITeamWorkspaceMemberRepository extends IBaseRepository<WorkspaceMember> {}
