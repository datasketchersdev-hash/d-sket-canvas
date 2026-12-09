import { User } from '../../../entities/user.entity';
import { IBaseRepository } from '../../../common/database';

export interface IInvitationUserRepository extends IBaseRepository<User> {}
