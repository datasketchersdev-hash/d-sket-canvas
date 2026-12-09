import { User } from '../../../entities/user.entity';
import { IBaseRepository } from '../../../common/database';

/**
 * Auth-specific User repository interface.
 *
 * Extends IBaseRepository<User> with auth-domain methods that need
 * the normally-hidden passwordHash column (select: false in the entity).
 */
export interface IAuthUserRepository extends IBaseRepository<User> {
  /**
   * Find a user by email, including a password retained after linking Google.
   * Used by validateUser() for login and password checks.
   */
  findByEmailWithPassword(email: string): Promise<User | null>;

  /**
   * Find any user by id, including the passwordHash column.
   * Used by changePassword() to verify the current password.
   */
  findByIdWithPassword(id: string): Promise<User | null>;
}
