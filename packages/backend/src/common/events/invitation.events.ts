/**
 * Invitation-related events (#136: Referral credits)
 */

export enum InvitationEventType {
  ACCEPTED = 'invitation.accepted',
}

export class InvitationAcceptedEvent {
  constructor(
    public readonly payload: {
      invitationId: string;
      inviterId: string;
      inviteeId: string;
      resourceType: 'workspace' | 'team' | 'canvas';
      resourceId: string;
      timestamp: Date;
    },
  ) {}
}
