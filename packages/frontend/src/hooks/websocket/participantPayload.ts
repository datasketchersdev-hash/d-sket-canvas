import type { Participant } from '@/types/collaboration';

/** Accept the gateway wire event and the older wrapped client contract. */
export function participantFromJoinedEvent(data: unknown): Participant | null {
  if (!data || typeof data !== 'object') return null;
  const value = data as Record<string, unknown>;
  const wrapped = value.participant;
  if (wrapped && typeof wrapped === 'object' && typeof (wrapped as Participant).id === 'string') {
    return wrapped as Participant;
  }
  if (typeof value.userId !== 'string' || !value.userId || typeof value.userName !== 'string') return null;
  const joinedAt = new Date(typeof value.timestamp === 'number' ? value.timestamp : Date.now());
  return {
    id: value.userId, name: value.userName, email: '', color: '',
    avatarUrl: typeof value.userAvatar === 'string' ? value.userAvatar : undefined,
    joinedAt, lastActiveAt: joinedAt, isOnline: true,
  };
}
