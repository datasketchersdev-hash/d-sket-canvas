import '@/__tests__/i18nForTests';

import { beforeEach, describe, expect, it, vi } from 'vitest';
import { renderHook, waitFor } from '@testing-library/react';
import { useInviteDashboard } from '../useInviteDashboard';

const mockGetSentInvitations = vi.fn();

vi.mock('@/lib/api/permission', () => ({
  permissionApi: {
    getSentInvitations: (...args: unknown[]) => mockGetSentInvitations(...args),
  },
}));

describe('useInviteDashboard', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('fetches invitations on mount', async () => {
    mockGetSentInvitations.mockResolvedValue({
      invitations: [{ id: '1', email: 'a@x.com', type: 'canvas', status: 'pending', role: 'editor', token: 't', invitedBy: 'u', createdAt: new Date().toISOString(), expiresAt: new Date().toISOString() }],
    });

    const { result } = renderHook(() => useInviteDashboard());

    await waitFor(() => {
      expect(mockGetSentInvitations).toHaveBeenCalledTimes(1);
      expect(result.current.invitations).toHaveLength(1);
      expect(result.current.loading).toBe(false);
    });
  });

  it('marks unavailable when API fails', async () => {
    mockGetSentInvitations.mockRejectedValue(new Error('api error'));

    const { result } = renderHook(() => useInviteDashboard());

    await waitFor(() => expect(result.current.unavailable).toBe(true));
    expect(result.current.loading).toBe(false);
  });

  it('refreshes invitations with fetchInvitations', async () => {
    mockGetSentInvitations
      .mockResolvedValueOnce({ invitations: [] })
      .mockResolvedValueOnce({
        invitations: [
          {
            id: '2',
            email: 'b@x.com',
            type: 'workspace',
            status: 'accepted',
            role: 'member',
            token: 'u',
            invitedBy: 'admin',
            createdAt: new Date().toISOString(),
            expiresAt: new Date().toISOString(),
          },
        ],
      });

    const { result } = renderHook(() => useInviteDashboard());

    await waitFor(() => expect(result.current.invitations).toHaveLength(0));

    await result.current.fetchInvitations();

    await waitFor(() => expect(result.current.invitations).toHaveLength(1));
    expect(mockGetSentInvitations).toHaveBeenCalledTimes(2);
  });
});
