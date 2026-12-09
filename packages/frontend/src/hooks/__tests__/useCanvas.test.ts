/**
 * useCanvas hook tests
 * Covers: useCanvas, useUpdateCanvas, useCreateCanvas, useDeleteCanvas
 *
 * Uses React Query's test utilities with a real QueryClient to verify
 * query keys, enabled flag, and mutation behavior (optimistic update,
 * rollback, cache invalidation).
 */

import { renderHook, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { vi } from 'vitest';
import * as React from 'react';

// ── Mock API layer ─────────────────────────────────────────────────

vi.mock('@/lib/api/canvas', () => ({
  getCanvas: vi.fn(),
  updateCanvas: vi.fn(),
  createCanvas: vi.fn(),
  deleteCanvas: vi.fn(),
}));

import {
  getCanvas as mockGetCanvas,
  updateCanvas as mockUpdateCanvas,
  createCanvas as mockCreateCanvas,
  deleteCanvas as mockDeleteCanvas,
} from '@/lib/api/canvas';

import { useCanvas, useUpdateCanvas, useCreateCanvas, useDeleteCanvas } from '../useCanvas';
import type { CanvasDocument } from '@/types';

// ── Helpers ────────────────────────────────────────────────────────

function makeClient() {
  return new QueryClient({
    defaultOptions: {
      queries: { retry: false },
      mutations: { retry: false },
    },
  });
}

function wrapper(client: QueryClient) {
  return ({ children }: { children: React.ReactNode }) =>
    React.createElement(QueryClientProvider, { client }, children);
}

const mockCanvas: CanvasDocument = {
  id: 'canvas-1',
  name: 'Test Canvas',
  nodes: [],
  edges: [],
  viewport: { x: 0, y: 0, zoom: 1 },
  settings: { gridEnabled: true, snapToGrid: true, gridSize: 20 },
  createdAt: '2026-01-01T00:00:00Z',
  updatedAt: '2026-01-01T00:00:00Z',
};

// ──────────────────────────────────────────────────────────────────

describe('useCanvas', () => {
  let qc: QueryClient;

  beforeEach(() => {
    qc = makeClient();
    vi.mocked(mockGetCanvas).mockResolvedValue(mockCanvas);
    vi.clearAllMocks();
  });

  it('fetches canvas when canvasId is provided', async () => {
    const { result } = renderHook(() => useCanvas('canvas-1'), {
      wrapper: wrapper(qc),
    });

    await waitFor(() => expect(result.current.isSuccess).toBe(true));

    expect(mockGetCanvas).toHaveBeenCalledWith('canvas-1');
    expect(result.current.data).toEqual(mockCanvas);
  });

  it('is disabled when canvasId is undefined', () => {
    const { result } = renderHook(() => useCanvas(undefined), {
      wrapper: wrapper(qc),
    });

    expect(result.current.fetchStatus).toBe('idle');
    expect(mockGetCanvas).not.toHaveBeenCalled();
  });

  it('returns error state when fetch fails', async () => {
    vi.mocked(mockGetCanvas).mockRejectedValue(new Error('Not found'));

    const { result } = renderHook(() => useCanvas('bad-id'), {
      wrapper: wrapper(qc),
    });

    await waitFor(() => expect(result.current.isError).toBe(true));
    expect(result.current.error).toBeInstanceOf(Error);
  });

  it('uses correct query key', async () => {
    renderHook(() => useCanvas('canvas-abc'), { wrapper: wrapper(qc) });
    await waitFor(() => expect(mockGetCanvas).toHaveBeenCalledWith('canvas-abc'));
    const cached = qc.getQueryData(['canvas', 'canvas-abc']);
    expect(cached).toBeDefined();
  });
});

// ──────────────────────────────────────────────────────────────────

describe('useUpdateCanvas', () => {
  let qc: QueryClient;

  beforeEach(() => {
    qc = makeClient();
    vi.mocked(mockUpdateCanvas).mockResolvedValue({ ...mockCanvas, name: 'Updated' });
    vi.clearAllMocks();
  });

  it('calls updateCanvas API with canvas id and data', async () => {
    const { result } = renderHook(() => useUpdateCanvas(), { wrapper: wrapper(qc) });

    result.current.mutate({ id: 'canvas-1', name: 'Updated' });

    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(mockUpdateCanvas).toHaveBeenCalledWith('canvas-1', { id: 'canvas-1', name: 'Updated' });
  });

  it('invalidates detail and list queries on settled update', async () => {
    const invalidateSpy = vi.spyOn(qc, 'invalidateQueries');

    const { result } = renderHook(() => useUpdateCanvas(), { wrapper: wrapper(qc) });

    result.current.mutate({ id: 'canvas-1', name: 'Updated' });

    await waitFor(() => expect(result.current.isSuccess).toBe(true));

    expect(invalidateSpy).toHaveBeenCalledWith(
      expect.objectContaining({ queryKey: ['canvas', 'canvas-1'] })
    );
    expect(invalidateSpy).toHaveBeenCalledWith(
      expect.objectContaining({ queryKey: ['canvases'] })
    );
  });

  it('rolls back on error (optimistic update)', async () => {
    // Pre-populate cache
    qc.setQueryData(['canvas', 'canvas-1'], mockCanvas);
    vi.mocked(mockUpdateCanvas).mockRejectedValue(new Error('Server error'));

    const { result } = renderHook(() => useUpdateCanvas(), { wrapper: wrapper(qc) });

    result.current.mutate({ id: 'canvas-1', name: 'Will Fail' });

    await waitFor(() => expect(result.current.isError).toBe(true));

    // Cache should be rolled back to original
    const cached = qc.getQueryData(['canvas', 'canvas-1']) as CanvasDocument;
    expect(cached?.name).toBe('Test Canvas');
  });
});

// ──────────────────────────────────────────────────────────────────

describe('useCreateCanvas', () => {
  let qc: QueryClient;

  beforeEach(() => {
    qc = makeClient();
    vi.mocked(mockCreateCanvas).mockResolvedValue({ ...mockCanvas, id: 'new-canvas' });
    vi.clearAllMocks();
  });

  it('calls createCanvas API', async () => {
    const { result } = renderHook(() => useCreateCanvas(), { wrapper: wrapper(qc) });

    result.current.mutate({ name: 'New Board' });

    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(mockCreateCanvas).toHaveBeenCalledWith({ name: 'New Board' });
  });

  it('invalidates canvases list on success', async () => {
    const invalidateSpy = vi.spyOn(qc, 'invalidateQueries');

    const { result } = renderHook(() => useCreateCanvas(), { wrapper: wrapper(qc) });
    result.current.mutate({ name: 'Board' });

    await waitFor(() => expect(result.current.isSuccess).toBe(true));

    expect(invalidateSpy).toHaveBeenCalledWith(
      expect.objectContaining({ queryKey: ['canvases'] })
    );
  });
});

// ──────────────────────────────────────────────────────────────────

describe('useDeleteCanvas', () => {
  let qc: QueryClient;

  beforeEach(() => {
    qc = makeClient();
    vi.mocked(mockDeleteCanvas).mockResolvedValue(undefined);
    vi.clearAllMocks();
  });

  it('calls deleteCanvas API', async () => {
    const { result } = renderHook(() => useDeleteCanvas(), { wrapper: wrapper(qc) });

    result.current.mutate('canvas-1');

    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(vi.mocked(mockDeleteCanvas).mock.calls[0][0]).toBe('canvas-1');
  });

  it('removes query cache and invalidates list on success', async () => {
    qc.setQueryData(['canvas', 'canvas-1'], mockCanvas);
    const invalidateSpy = vi.spyOn(qc, 'invalidateQueries');

    const { result } = renderHook(() => useDeleteCanvas(), { wrapper: wrapper(qc) });
    result.current.mutate('canvas-1');

    await waitFor(() => expect(result.current.isSuccess).toBe(true));

    // Query for the deleted canvas should be gone
    expect(qc.getQueryData(['canvas', 'canvas-1'])).toBeUndefined();
    expect(invalidateSpy).toHaveBeenCalledWith(
      expect.objectContaining({ queryKey: ['canvases'] })
    );
  });
});
