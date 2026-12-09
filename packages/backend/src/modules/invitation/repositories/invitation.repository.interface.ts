import { Invitation } from '../../../entities/invitation.entity';
import { IBaseRepository } from '../../../common/database';
import { DeepPartial } from 'typeorm';

export interface IInvitationRepository extends IBaseRepository<Invitation> {
  /**
   * Persist an already-fetched or in-memory entity.
   */
  save(entity: Invitation): Promise<Invitation>;

  /**
   * Build an in-memory entity without persisting.
   */
  build(data: DeepPartial<Invitation>): Invitation;

  /**
   * Remove an entity by reference (hard delete).
   */
  remove(entity: Invitation): Promise<void>;

  /**
   * Find all pending (not accepted) invitations for a given email,
   * with workspace/team/canvas/inviter relations eagerly loaded.
   */
  findPendingForEmail(email: string): Promise<Invitation[]>;
}
