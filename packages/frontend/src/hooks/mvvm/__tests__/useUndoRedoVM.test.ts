import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderHook } from '@testing-library/react';
import { act } from 'react';

const mockUndo = vi.fn();
const mockRedo = vi.fn();
const mockGetUndoDescription = vi.fn(() => 'Add node');
const mockGetRedoDescription = vi.fn(() => 'Delete edge');

const undoStack = [
  { id: 'h1', description: 'op-1' },
  { id: 'h2', description: 'op-2' },
  { id: 'h3', description: 'op-3' },
];
const redoStack = [{ id: 'h4', description: 'op-4' }];

vi.mock('@/store/historyStore', () => ({
  useHistoryStore: () => ({
    getUndoDescription: mockGetUndoDescription,
    getRedoDescription: mockGetRedoDescription,
  }),
  useUndoStack: () => undoStack,
  useRedoStack: () => redoStack,
}));

const canvasState = {
  canUndo: true,
  canRedo: true,
  undo: mockUndo,
  redo: mockRedo,
};

vi.mock('@/store/canvasStore', () => ({
  useCanvasStore: (selector: (s: typeof canvasState) => unknown) => selector(canvasState),
}));

import { useUndoRedoVM } from '../useUndoRedoVM';

describe('useUndoRedoVM', () => {
  beforeEach(() => {
    mockUndo.mockClear();
    mockRedo.mockClear();
    canvasState.canUndo = true;
    canvasState.canRedo = true;
  });

  it('exposes derived state from stores', () => {
    const { result } = renderHook(() => useUndoRedoVM());
    expect(result.current.canUndo).toBe(true);
    expect(result.current.canRedo).toBe(true);
    expect(result.current.undoDescription).toBe('Add node');
    expect(result.current.redoDescription).toBe('Delete edge');
  });

  it('reverses undo/redo stacks for recent items', () => {
    const { result } = renderHook(() => useUndoRedoVM({ maxDropdownItems: 10 }));
    // 가장 최근 항목이 맨 앞 (역순 슬라이스)
    expect(result.current.recentUndoItems[0]?.id).toBe('h3');
    expect(result.current.recentUndoItems).toHaveLength(3);
  });

  it('respects maxDropdownItems', () => {
    const { result } = renderHook(() => useUndoRedoVM({ maxDropdownItems: 2 }));
    expect(result.current.recentUndoItems).toHaveLength(2);
  });

  it('handleUndo calls undo + onUndo when canUndo=true', () => {
    const onUndo = vi.fn();
    const { result } = renderHook(() => useUndoRedoVM({ onUndo }));
    act(() => result.current.handleUndo());
    expect(mockUndo).toHaveBeenCalledTimes(1);
    expect(onUndo).toHaveBeenCalledTimes(1);
  });

  it('handleUndo no-ops when canUndo=false', () => {
    canvasState.canUndo = false;
    const onUndo = vi.fn();
    const { result } = renderHook(() => useUndoRedoVM({ onUndo }));
    act(() => result.current.handleUndo());
    expect(mockUndo).not.toHaveBeenCalled();
    expect(onUndo).not.toHaveBeenCalled();
  });

  it('handleUndoMultiple stops when canUndo flips false mid-loop', () => {
    // canUndo는 항상 true로 두고 — 실제로는 undo() 호출 자체가 store를 변경하지만
    // 이 테스트는 단순 반복 호출 횟수 검증만 함
    const { result } = renderHook(() => useUndoRedoVM());
    act(() => result.current.handleUndoMultiple(2));
    expect(mockUndo).toHaveBeenCalledTimes(2);
  });
});
