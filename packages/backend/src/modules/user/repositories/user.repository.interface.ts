import { User } from '../../../entities/user.entity';
import { IBaseRepository } from '../../../common/database';

/**
 * User repository interface for the user module.
 *
 * Standard CRUD for profile and settings management.
 * Auth-specific operations (password fetch, OAuth lock) live in
 * IAuthUserRepository instead.
 */
export type IUserRepository = IBaseRepository<User>;
