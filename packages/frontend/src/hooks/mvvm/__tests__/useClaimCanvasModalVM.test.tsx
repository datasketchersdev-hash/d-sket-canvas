import type { PropsWithChildren } from 'react';
import { act, renderHook, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter, useLocation } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { GUEST_MEETING_INTENT_KEY } from '@/hooks/useAuthEntry';
import { claimGuestCanvas } from '@/lib/api/canvas';
import { clearGuestCanvas, hasGuestCanvas } from '@/lib/guestCanvasStore';
import { useClaimCanvasModalVM } from '../useClaimCanvasModalVM';

vi.mock('@/lib/api/canvas', () => ({ claimGuestCanvas: vi.fn() }));
vi.mock('@/lib/guestCanvasStore', () => ({
  clearGuestCanvas: vi.fn(),
  hasGuestCanvas: vi.fn().mockResolvedValue(true),
  loadGuestCanvas: vi.fn().mockResolvedValue({ name: 'Guest notes', updatedAt: '2026-12-08', nodes: [], edges: [] }),
}));
vi.mock('@/hooks/mvvm/useToastVM', () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

describe('guest meeting handoff', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    sessionStorage.setItem(GUEST_MEETING_INTENT_KEY, '1');
  });

  function mountedAt(path: string) {
    const queryClient = new QueryClient();
    const wrapper = ({ children }: PropsWithChildren) => (
      <MemoryRouter initialEntries={[path]}><QueryClientProvider client={queryClient}>{children}</QueryClientProvider></MemoryRouter>
    );
    return renderHook(() => ({ modal: useClaimCanvasModalVM({ enabled: true }), location: useLocation() }), { wrapper });
  }

  it('does not show the claim dialog over an invitation', () => {
    const { result } = mountedAt('/invite/abc');
    expect(result.current.modal.open).toBe(false);
    expect(hasGuestCanvas).not.toHaveBeenCalled();
    expect(sessionStorage.getItem(GUEST_MEETING_INTENT_KEY)).toBe('1');
  });

  it('opens meeting settings on the saved canvas and consumes the intent only after claiming it', async () => {
    vi.mocked(claimGuestCanvas).mockResolvedValueOnce({ id: 'saved-board' } as Awaited<ReturnType<typeof claimGuestCanvas>>);
    const { result } = mountedAt('/');
    await waitFor(() => expect(result.current.modal.open).toBe(true));
    await act(() => result.current.modal.handleClaim());
    expect(clearGuestCanvas).toHaveBeenCalledOnce();
    expect(sessionStorage.getItem(GUEST_MEETING_INTENT_KEY)).toBeNull();
    expect(result.current.location).toMatchObject({ pathname: '/canvas/saved-board', state: { openBetaMeeting: true } });
  });

  it('keeps the notes and intent when the claim fails, and clears only the intent on Later', async () => {
    vi.mocked(claimGuestCanvas).mockRejectedValueOnce(new Error('Fixture save failed'));
    const { result } = mountedAt('/');
    await waitFor(() => expect(result.current.modal.open).toBe(true));
    await act(() => result.current.modal.handleClaim());
    expect(clearGuestCanvas).not.toHaveBeenCalled();
    expect(sessionStorage.getItem(GUEST_MEETING_INTENT_KEY)).toBe('1');
    act(() => result.current.modal.handleLater());
    expect(clearGuestCanvas).not.toHaveBeenCalled();
    expect(sessionStorage.getItem(GUEST_MEETING_INTENT_KEY)).toBeNull();
  });
});
