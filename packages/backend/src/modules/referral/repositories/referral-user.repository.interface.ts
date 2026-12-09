import { User } from '../../../entities/user.entity';
import { IBaseRepository } from '../../../common/database';

export interface IReferralUserRepository extends IBaseRepository<User> {}
