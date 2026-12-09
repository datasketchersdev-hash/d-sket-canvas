import { Session } from '../../../entities/session.entity';
import { IBaseRepository } from '../../../common/database';

/**
 * Session repository interface.
 *
 * Extends IBaseRepository<Session> with credential-specific revocation.
 */
export interface ISessionRepository extends IBaseRepository<Session> {
  /**
   * Clear the credential only if the row still holds its exact hash.
   */
  clearRefreshHash(userId: string, hash: string): Promise<void>;
}
