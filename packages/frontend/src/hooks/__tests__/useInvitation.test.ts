import { describe, it, expect, beforeEach, vi } from 'vitest';
import { renderHook, waitFor } from '@testing-library/react';

// ── mocks ────────────────────────────────────────────────────────────────────

const mockGetInvitation = vi.fn();
const mockAcceptInvitation = vi.fn();
const mockDeclineInvitation = vi.fn();

vi.mock('@/lib/api/permission', () => ({
  permissionApi: {
    getInvitation: (...args: unknown[]) => mockGetInvitation(...args),
    acceptInvitation: (...args: unknown[]) => mockAcceptInvitation(...args),
    declineInvitation: (...args: unknown[]) => mockDeclineInvitation(...args),
  },
}));

const mockNavigate = vi.fn();
vi.mock('react-router-dom', () => ({
  useNavigate: () => mockNavigate,
}));

const mockSetRedirectPath = vi.fn();
vi.mock('@/store/authStore', () => ({
  useAuthStore: () => ({ setRedirectPath: mockSetRedirectPath }),
  useIsAuthenticated: () => false,
}));

vi.mock('react-i18next', () => ({
  useTranslation: () => ({
    t: (key: string) => key,
  }),
}));

// ── tests ────────────────────────────────────────────────────────────────────

import { useInvitation } from '../useInvitation';

const VALID_UUID = '550e8400-e29b-41d4-a716-446655440000';

describe('useInvitation — token UUID validation (#623)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockGetInvitation.mockResolvedValue({ invitation: { id: '1', type: 'workspace', role: 'member', expiresAt: new Date(Date.now() + 86400000).toISOString() } });
  });

  it('calls API for a valid UUID token', async () => {
    renderHook(() => useInvitation(VALID_UUID));
    await waitFor(() => expect(mockGetInvitation).toHaveBeenCalledWith(VALID_UUID));
  });

  it('blocks API call for a token missing hyphens', async () => {
    renderHook(() => useInvitation('550e8400e29b41d4a716446655440000'));
    await waitFor(() => expect(mockGetInvitation).not.toHaveBeenCalled());
  });

  it('blocks API call for a too-short token', async () => {
    renderHook(() => useInvitation('short'));
    await waitFor(() => expect(mockGetInvitation).not.toHaveBeenCalled());
  });

  it('blocks API call for a token with invalid characters', async () => {
    renderHook(() => useInvitation('550e8400-e29b-41d4-a716-44665544000z'));
    await waitFor(() => expect(mockGetInvitation).not.toHaveBeenCalled());
  });

  it('blocks API call for an empty token', async () => {
    renderHook(() => useInvitation(''));
    await waitFor(() => expect(mockGetInvitation).not.toHaveBeenCalled());
  });

  it('blocks API call for undefined token', async () => {
    renderHook(() => useInvitation(undefined));
    await waitFor(() => expect(mockGetInvitation).not.toHaveBeenCalled());
  });

  it('sets error state for invalid token', async () => {
    const { result } = renderHook(() => useInvitation('not-a-uuid'));
    await waitFor(() => expect(result.current.isLoading).toBe(false));
    expect(result.current.error).toBe('invitation.invalidLink');
    expect(result.current.invitation).toBeNull();
  });

  it('handleAccept blocks API call when token is invalid', async () => {
    const { result } = renderHook(() => useInvitation('not-a-uuid'));
    await waitFor(() => expect(result.current.isLoading).toBe(false));
    await result.current.handleAccept();
    expect(mockAcceptInvitation).not.toHaveBeenCalled();
  });

  it('handleDecline blocks API call when token is invalid', async () => {
    const { result } = renderHook(() => useInvitation('not-a-uuid'));
    await waitFor(() => expect(result.current.isLoading).toBe(false));
    await result.current.handleDecline();
    expect(mockDeclineInvitation).not.toHaveBeenCalled();
  });
});
