import { User } from '../../../entities/user.entity';
import { IBaseRepository } from '../../../common/database';

export interface ITeamUserRepository extends IBaseRepository<User> {}
