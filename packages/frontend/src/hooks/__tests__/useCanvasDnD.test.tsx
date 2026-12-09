import { describe, it, expect, vi, beforeEach } from 'vitest';
import { act, renderHook } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { DragEndEvent } from '@dnd-kit/core';
import type { ReactNode } from 'react';

import { useCanvasDnD } from '../useCanvasDnD';

const moveCanvasToFolder = vi.fn();
const toastError = vi.fn();

vi.mock('@/lib/api/folder', () => ({
  folderApi: {
    moveCanvasToFolder: (...args: unknown[]) => moveCanvasToFolder(...args),
  },
}));

vi.mock('@/lib/logger', () => ({
  logger: {
    error: vi.fn(),
  },
}));

vi.mock('@/store/toastStore', () => ({
  toast: {
    success: () => {},
    error: (...args: unknown[]) => toastError(...args),
  },
}));

vi.mock('@/lib/errors', () => ({
  getErrorMessage: () => 'oops',
}));

const makeEvent = (canvasId: string, folderId: string | null, over = true) =>
  ({
    active: { id: canvasId, data: { current: { type: 'canvas', canvasId, canvasName: `Canvas ${canvasId}` } } },
    over: over ? { id: folderId ?? 'root', data: { current: { type: folderId ? 'folder' : 'breadcrumb', folderId } } } : null,
  }) as unknown as DragEndEvent;

const createWrapper = (queryClient: QueryClient) =>
  ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
  );

describe('useCanvasDnD', () => {
  const t = (key: string) => key;

  beforeEach(() => {
    vi.clearAllMocks();
    toastError.mockReset();
  });

  it('applies optimistic update and invalidates queries through injected options', async () => {
    const queryClient = new QueryClient({
      defaultOptions: {
        queries: { retry: false },
      },
    });

    queryClient.setQueryData(['canvases-test'], {
      canvases: [{ id: 'c1', folderId: 'old' }],
    });

    moveCanvasToFolder.mockResolvedValue(undefined);

    const queryKeySpy = vi.fn(() => ['canvases-test']);
    const folderQueryKeySpy = vi.fn(() => ['folders-test']);
    const buildOptimisticCanvasesData = vi.fn((old: { canvases?: Array<{ id: string; folderId?: string | null }> } | undefined, canvasId: string, folderId: string | null) => {
      if (!old) return old;
      return {
        ...old,
        canvases: old.canvases?.map((canvas) => (canvas.id === canvasId ? { ...canvas, folderId } : canvas)),
      };
    });

    const { result } = renderHook(
      () =>
        useCanvasDnD(t, {
          moveCanvasToFolder: (...args: unknown[]) => moveCanvasToFolder(...args),
          canvasesQueryKey: queryKeySpy,
          foldersQueryKey: folderQueryKeySpy,
          buildOptimisticCanvasesData,
        }),
      { wrapper: createWrapper(queryClient) },
    );

    const invalidateSpy = vi.spyOn(queryClient, 'invalidateQueries');

    await act(async () => {
      await result.current.handleDragEnd(makeEvent('c1', 'new-folder'));
    });

    expect(moveCanvasToFolder).toHaveBeenCalledWith('c1', 'new-folder');
    expect(queryKeySpy).toHaveBeenCalledTimes(1);
    expect(folderQueryKeySpy).toHaveBeenCalledTimes(1);
    expect(buildOptimisticCanvasesData).toHaveBeenCalledWith(
      { canvases: [{ id: 'c1', folderId: 'old' }] },
      'c1',
      'new-folder',
    );
    expect(queryClient.getQueryData(['canvases-test'])).toEqual({ canvases: [{ id: 'c1', folderId: 'new-folder' }] });
    expect(invalidateSpy).toHaveBeenCalledWith({ queryKey: ['canvases-test'] });
    expect(invalidateSpy).toHaveBeenCalledWith({ queryKey: ['folders-test'] });
  });

  it('restores previous cache and shows toast error when move API fails', async () => {
    const queryClient = new QueryClient({
      defaultOptions: {
        queries: { retry: false },
      },
    });

    queryClient.setQueryData(['canvases'], {
      canvases: [{ id: 'c1', folderId: 'old' }],
    });
    queryClient.setQueryData(['folder'], { value: 'ok' });
    moveCanvasToFolder.mockRejectedValue(new Error('network'));

    const { result } = renderHook(() => useCanvasDnD(t), { wrapper: createWrapper(queryClient) });

    await act(async () => {
      await result.current.handleDragEnd(makeEvent('c1', 'new-folder'));
    });

    expect(result.current.activeDrag).toBeNull();
    expect(queryClient.getQueryData(['canvases'])).toEqual({ canvases: [{ id: 'c1', folderId: 'old' }] });
    expect(toastError).toHaveBeenCalled();
  });
});
