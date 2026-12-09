import { ShareLink } from '../../../entities';
import { IBaseRepository } from '../../../common/database';

export interface IShareLinkRepository extends IBaseRepository<ShareLink> {
  /**
   * Atomically increment useCount with a SQL-level WHERE guard.
   * Throws GoneException if maxUses is set and already reached.
   */
  atomicIncrementUseCount(linkId: string, maxUses: number | null): Promise<void>;
}
