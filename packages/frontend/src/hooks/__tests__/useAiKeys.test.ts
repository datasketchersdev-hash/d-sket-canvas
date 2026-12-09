import { renderHook } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { queryKeys } from '@/lib/queryKeys';

const mocks = vi.hoisted(() => ({
  useIsAuthenticated: vi.fn(),
  useQuery: vi.fn(),
  useMutation: vi.fn(),
  invalidateQueries: vi.fn(),
  getAIKeys: vi.fn(),
  registerAIKey: vi.fn(),
  deleteAIKey: vi.fn(),
}));

vi.mock('@/store/authStore', () => ({
  useIsAuthenticated: () => mocks.useIsAuthenticated(),
}));

vi.mock('@tanstack/react-query', () => ({
  useQuery: (...args: Parameters<typeof mocks.useQuery>) => mocks.useQuery(...args),
  useMutation: (...args: Parameters<typeof mocks.useMutation>) => mocks.useMutation(...args),
  useQueryClient: () => ({ invalidateQueries: mocks.invalidateQueries }),
}));

vi.mock('@/lib/api/aiKeys', () => ({
  getAIKeys: mocks.getAIKeys,
  registerAIKey: mocks.registerAIKey,
  deleteAIKey: mocks.deleteAIKey,
}));

import { useAiKeys } from '../useAiKeys';

describe('useAiKeys', () => {
  let registerOptions: { mutationFn: typeof mocks.registerAIKey; onSuccess?: (data: unknown) => void };
  let deleteOptions: { mutationFn: typeof mocks.deleteAIKey; onSuccess?: (data: unknown) => void };

  beforeEach(() => {
    vi.clearAllMocks();

    mocks.useIsAuthenticated.mockReturnValue(true);

    mocks.useQuery.mockReturnValue({
      data: [],
      isLoading: false,
    });

    registerOptions = undefined as unknown as {
      mutationFn: typeof mocks.registerAIKey;
      onSuccess?: (data: unknown) => void;
    };
    deleteOptions = undefined as unknown as {
      mutationFn: typeof mocks.deleteAIKey;
      onSuccess?: (data: unknown) => void;
    };

    mocks.useMutation.mockImplementation((options: any) => {
      if (options.mutationFn === mocks.registerAIKey) {
        registerOptions = options;
      } else {
        deleteOptions = options;
      }

      const mutateAsync = vi.fn(async (payload: unknown) => {
        const result = await options.mutationFn(payload);
        options.onSuccess?.(result);
        return result;
      });

      return {
        mutateAsync,
        isPending: false,
      };
    });
  });

  it('uses centralized aiKeys query key for fetching', () => {
    renderHook(() => useAiKeys());

    expect(mocks.useQuery).toHaveBeenCalledWith(
      expect.objectContaining({
        queryKey: queryKeys.aiKeys.all(),
        queryFn: mocks.getAIKeys,
        enabled: true,
      }),
    );
  });

  it('invalidates centralized aiKeys query when register succeeds', async () => {
    mocks.registerAIKey.mockResolvedValue({ id: 'k1' } as any);

    const { result } = renderHook(() => useAiKeys());

    await result.current.registerKey({ provider: 'openai', apiKey: 'sk-test' });

    expect(registerOptions?.onSuccess).toBeTypeOf('function');
    expect(mocks.invalidateQueries).toHaveBeenCalledWith({ queryKey: queryKeys.aiKeys.all() });
  });

  it('invalidates centralized aiKeys query when delete succeeds', async () => {
    mocks.deleteAIKey.mockResolvedValue(undefined);

    const { result } = renderHook(() => useAiKeys());

    await result.current.removeKey('openai');

    expect(deleteOptions?.onSuccess).toBeTypeOf('function');
    expect(mocks.invalidateQueries).toHaveBeenCalledWith({ queryKey: queryKeys.aiKeys.all() });
  });

  it('does not call query when not authenticated', () => {
    mocks.useIsAuthenticated.mockReturnValue(false);

    renderHook(() => useAiKeys());

    expect(mocks.useQuery).toHaveBeenCalledWith(
      expect.objectContaining({
        enabled: false,
      }),
    );
  });
});
