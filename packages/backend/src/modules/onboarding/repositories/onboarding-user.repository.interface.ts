import { User } from '../../../entities/user.entity';
import { IBaseRepository } from '../../../common/database';

export interface IOnboardingUserRepository extends IBaseRepository<User> {
  /**
   * Execute raw SQL — used for JSONB preference merges (onboarding steps / completion).
   */
  query(sql: string, params?: unknown[]): Promise<unknown>;
}
