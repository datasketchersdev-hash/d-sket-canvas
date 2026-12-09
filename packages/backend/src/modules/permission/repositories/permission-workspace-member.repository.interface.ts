import { WorkspaceMember } from '../../../entities/workspace-member.entity';
import { IBaseRepository } from '../../../common/database';

export interface IPermissionWorkspaceMemberRepository extends IBaseRepository<WorkspaceMember> {}
