import { renderHook } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { queryKeys } from '@/lib/queryKeys';
import { useCanvasCardPrefetch } from '../useCanvasCardPrefetch';

const mocks = vi.hoisted(() => ({
  prefetchQuery: vi.fn(),
  getCanvas: vi.fn(),
}));

vi.mock('@tanstack/react-query', () => ({
  useQueryClient: () => ({ prefetchQuery: mocks.prefetchQuery }),
}));

vi.mock('@/lib/api/canvas', () => ({
  getCanvas: mocks.getCanvas,
}));

describe('useCanvasCardPrefetch', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('prefetches canvas detail for non-overlay cards', async () => {
    mocks.getCanvas.mockResolvedValue({ id: 'canvas-1', name: 'Test Canvas' });

    const { result } = renderHook(() => useCanvasCardPrefetch('canvas-1', false));
    result.current();

    const queryOptions = mocks.prefetchQuery.mock.calls[0]?.[0];

    expect(queryOptions).toBeDefined();
    expect(queryOptions.queryKey).toEqual(queryKeys.canvases.detail('canvas-1'));
    expect(queryOptions.staleTime).toBe(1000 * 60 * 5);

    await queryOptions.queryFn();

    expect(mocks.getCanvas).toHaveBeenCalledWith('canvas-1');
    expect(mocks.prefetchQuery).toHaveBeenCalledTimes(1);
  });

  it('does not prefetch for overlay cards', () => {
    const { result } = renderHook(() => useCanvasCardPrefetch('canvas-1', true));

    result.current();

    expect(mocks.prefetchQuery).not.toHaveBeenCalled();
    expect(mocks.getCanvas).not.toHaveBeenCalled();
  });
});
