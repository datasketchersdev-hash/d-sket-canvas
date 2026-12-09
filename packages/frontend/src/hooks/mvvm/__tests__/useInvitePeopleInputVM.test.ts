import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderHook, act } from '@testing-library/react';

import { useInvitePeopleInputVM } from '../useInvitePeopleInputVM';

const mockSearchUsersByEmail = vi.fn();

vi.mock('@/lib/api/permission', () => ({
  permissionApi: {
    searchUsersByEmail: (...args: unknown[]) => mockSearchUsersByEmail(...args),
  },
}));

describe('useInvitePeopleInputVM', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockSearchUsersByEmail.mockResolvedValue({
      users: [
        { id: 'u1', email: 'a@example.com', name: 'Alice' },
        { id: 'u2', email: 'b@example.com', name: 'Bob' },
      ],
    });
  });

  it('starts with no suggestions', () => {
    const { result } = renderHook(() => useInvitePeopleInputVM());
    expect(result.current.suggestions).toEqual([]);
    expect(result.current.isLoadingSuggestions).toBe(false);
  });

  it('searches users and populates suggestions', async () => {
    const { result } = renderHook(() => useInvitePeopleInputVM());

    await act(async () => {
      await result.current.searchUsersByEmail(' alice ');
    });

    expect(mockSearchUsersByEmail).toHaveBeenCalledWith('alice');
    expect(result.current.suggestions).toHaveLength(2);
    expect(result.current.suggestions[0]?.email).toBe('a@example.com');
    expect(result.current.isLoadingSuggestions).toBe(false);
  });

  it('clears and skips API call for blank input', async () => {
    const { result } = renderHook(() => useInvitePeopleInputVM());

    await act(async () => {
      await result.current.searchUsersByEmail('   ');
    });

    expect(mockSearchUsersByEmail).not.toHaveBeenCalled();
    expect(result.current.suggestions).toEqual([]);
    expect(result.current.isLoadingSuggestions).toBe(false);
  });

  it('clears suggestions and loading state on demand', async () => {
    const { result } = renderHook(() => useInvitePeopleInputVM());

    await act(async () => {
      await result.current.searchUsersByEmail('alice');
    });
    expect(result.current.suggestions).toHaveLength(2);

    await act(async () => {
      result.current.clearSuggestions();
    });

    expect(result.current.suggestions).toEqual([]);
    expect(result.current.isLoadingSuggestions).toBe(false);
  });

  it('ignores stale search result if a newer search started after it', async () => {
    const { result } = renderHook(() => useInvitePeopleInputVM());
    let resolveFirstRequest: (value: { users: Array<{ id: string; email: string; name: string }> }) => void;
    const firstRequest = new Promise<{ users: Array<{ id: string; email: string; name: string }> }>(
      (resolve) => {
        resolveFirstRequest = resolve;
      },
    );

    mockSearchUsersByEmail
      .mockReturnValueOnce(firstRequest)
      .mockResolvedValueOnce({
        users: [{ id: 'u3', email: 'new@example.com', name: 'NewUser' }],
      });

    await act(async () => {
      void result.current.searchUsersByEmail('old');
      await result.current.searchUsersByEmail('new');
    });

    resolveFirstRequest!({ users: [{ id: 'u9', email: 'old@example.com', name: 'OldUser' }] });

    await act(async () => {
      await Promise.resolve();
    });

    expect(result.current.suggestions).toEqual([{ id: 'u3', email: 'new@example.com', name: 'NewUser' }]);
  });

  it('falls back to empty suggestions on API failure', async () => {
    mockSearchUsersByEmail.mockRejectedValue(new Error('network'));
    const { result } = renderHook(() => useInvitePeopleInputVM());

    await act(async () => {
      await result.current.searchUsersByEmail('alice');
    });

    expect(result.current.suggestions).toEqual([]);
    expect(result.current.isLoadingSuggestions).toBe(false);
  });
});
