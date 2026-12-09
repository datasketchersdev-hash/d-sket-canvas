/**
 * useSnapNodeResizer Unit Tests — #1258, EPIC #1202 Phase 1
 *
 * 검증 목록:
 * 1. handleResize → ctx.onResize(nodeId, params) + onResize(e, params) (순서)
 * 2. handleResizeEnd → ctx.onResizeEnd(nodeId, {x,y,width,height}) + onResizeEnd(e, params)
 * 3. ctx === null (provider 없음) → no-op 안전, caller 콜백은 그대로 호출
 * 4. caller 콜백 미제공 시 에러 없이 ctx 만 호출
 * 5. useNodeId() === null → nodeId fallback ''
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderHook } from '@testing-library/react';

let mockNodeId: string | null = 'node-1';
const mockCtxOnResize = vi.fn();
const mockCtxOnResizeEnd = vi.fn();
let mockCtx: { onResize: typeof mockCtxOnResize; onResizeEnd: typeof mockCtxOnResizeEnd } | null = {
  onResize: mockCtxOnResize,
  onResizeEnd: mockCtxOnResizeEnd,
};

vi.mock('@xyflow/react', () => ({
  NodeResizer: () => null,
  useNodeId: () => mockNodeId,
}));

vi.mock('@/hooks/ResizeSnapContext', () => ({
  useResizeSnap: () => mockCtx,
}));

import { useSnapNodeResizer } from '../useSnapNodeResizer';

describe('useSnapNodeResizer', () => {
  beforeEach(() => {
    mockCtxOnResize.mockClear();
    mockCtxOnResizeEnd.mockClear();
    mockNodeId = 'node-1';
    mockCtx = { onResize: mockCtxOnResize, onResizeEnd: mockCtxOnResizeEnd };
  });

  it('forwards resize events to ResizeSnapContext, then to caller (with nodeId binding)', () => {
    const onResize = vi.fn();
    const onResizeEnd = vi.fn();

    const { result } = renderHook(() =>
      useSnapNodeResizer({ onResize, onResizeEnd }),
    );

    const fakeEvt = { type: 'resize' } as unknown as Parameters<typeof result.current.handleResize>[0];
    const params = { x: 1, y: 2, width: 100, height: 50, direction: [1, 0] as [number, number] };

    // 1. handleResize: ctx first, caller second.
    result.current.handleResize(fakeEvt, params);
    expect(mockCtxOnResize).toHaveBeenCalledWith('node-1', params);
    expect(onResize).toHaveBeenCalledWith(fakeEvt, params);
    expect(mockCtxOnResize.mock.invocationCallOrder[0]).toBeLessThan(
      onResize.mock.invocationCallOrder[0],
    );

    // 2. handleResizeEnd passes only {x,y,width,height} to ctx.
    const endParams = { x: 1, y: 2, width: 100, height: 50, direction: [0, 1] as [number, number] };
    result.current.handleResizeEnd(fakeEvt, endParams);
    expect(mockCtxOnResizeEnd).toHaveBeenCalledWith('node-1', { x: 1, y: 2, width: 100, height: 50 });
    expect(onResizeEnd).toHaveBeenCalledWith(fakeEvt, endParams);
  });

  it('is a no-op against ctx when provider is missing, but still forwards to caller', () => {
    mockCtx = null;
    const onResize = vi.fn();
    const onResizeEnd = vi.fn();
    const { result } = renderHook(() =>
      useSnapNodeResizer({ onResize, onResizeEnd }),
    );
    const evt = {} as unknown as Parameters<typeof result.current.handleResize>[0];
    const params = { x: 0, y: 0, width: 10, height: 10, direction: [0, 0] as [number, number] };

    expect(() => result.current.handleResize(evt, params)).not.toThrow();
    expect(() => result.current.handleResizeEnd(evt, params)).not.toThrow();
    expect(mockCtxOnResize).not.toHaveBeenCalled();
    expect(mockCtxOnResizeEnd).not.toHaveBeenCalled();
    expect(onResize).toHaveBeenCalled();
    expect(onResizeEnd).toHaveBeenCalled();
  });

  it('falls back to nodeId="" when useNodeId() returns null, with no caller callbacks', () => {
    mockNodeId = null;
    const { result } = renderHook(() => useSnapNodeResizer({}));
    const evt = {} as unknown as Parameters<typeof result.current.handleResize>[0];
    const params = { x: 5, y: 6, width: 7, height: 8, direction: [1, 1] as [number, number] };

    result.current.handleResize(evt, params);
    expect(mockCtxOnResize).toHaveBeenCalledWith('', params);

    result.current.handleResizeEnd(evt, params);
    expect(mockCtxOnResizeEnd).toHaveBeenCalledWith('', { x: 5, y: 6, width: 7, height: 8 });
  });
});
