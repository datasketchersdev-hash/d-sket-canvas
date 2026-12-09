import { describe, expect, it } from 'vitest';
import { participantFromJoinedEvent } from '../participantPayload';

describe('gateway participant joined payload', () => {
  it('maps the real flat gateway event into a valid presence entry', () => {
    const entry = participantFromJoinedEvent({ userId: 'u1', userName: 'Synthetic editor', userAvatar: null, timestamp: 1234 });
    expect(entry).toMatchObject({ id: 'u1', name: 'Synthetic editor', isOnline: true, joinedAt: new Date(1234) });
  });
  it('retains the older wrapped event contract', () => {
    const participant = { id: 'u2', name: 'Synthetic owner' };
    expect(participantFromJoinedEvent({ participant })).toBe(participant);
  });
  it.each([null, undefined, {}, { userName: 'Missing identity' }, { userId: '' }])(
    'rejects malformed events instead of adding undefined participants: %j',
    payload => expect(participantFromJoinedEvent(payload)).toBeNull(),
  );
});
