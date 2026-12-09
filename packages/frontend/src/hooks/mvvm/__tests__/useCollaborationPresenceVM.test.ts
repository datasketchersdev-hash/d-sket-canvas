import { describe, it, expect, vi } from 'vitest';
import { renderHook } from '@testing-library/react';

const collabState = {
  cursors: new Map([['u2', { x: 10, y: 20 }]]),
  selections: new Map([['u2', { nodeIds: ['n1'] }]]),
  participants: [
    { id: 'me', name: 'Me', color: '#0f0', joinedAt: '2026-05-10T00:00:00Z' },
    { id: 'u2', name: 'Bob', color: '#f00', joinedAt: '2026-05-10T01:00:00Z' },
    { id: 'u3', name: 'Carol', color: '#00f', joinedAt: '2026-05-10T02:00:00Z' },
  ],
};

vi.mock('@/store/collaborationStore', () => ({
  useCollaborationStore: (selector: (s: typeof collabState) => unknown) => selector(collabState),
}));

const authState = { user: { id: 'me', name: 'Me' } };

vi.mock('@/store/authStore', () => ({
  useAuthStore: (selector: (s: typeof authState) => unknown) => selector(authState),
}));

import { useCollaborationPresenceVM } from '../useCollaborationPresenceVM';

describe('useCollaborationPresenceVM', () => {
  it('returns currentUser + all participants from stores', () => {
    const { result } = renderHook(() => useCollaborationPresenceVM());
    expect(result.current.currentUser?.id).toBe('me');
    expect(result.current.participants).toHaveLength(3);
  });

  it('filters currentUser out of otherParticipants', () => {
    const { result } = renderHook(() => useCollaborationPresenceVM());
    expect(result.current.otherParticipants).toHaveLength(2);
    expect(result.current.otherParticipants.map((p) => p.id)).toEqual(['u2', 'u3']);
  });

  it('builds id → participant map', () => {
    const { result } = renderHook(() => useCollaborationPresenceVM());
    expect(result.current.participantsMap.get('u2')?.name).toBe('Bob');
    expect(result.current.participantsMap.size).toBe(3);
  });

  it('exposes cursors/selections maps unchanged', () => {
    const { result } = renderHook(() => useCollaborationPresenceVM());
    expect(result.current.cursors.get('u2')).toEqual({ x: 10, y: 20 });
    expect(result.current.selections.get('u2')?.nodeIds).toEqual(['n1']);
  });
});
