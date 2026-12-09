/**
 * useDragDropProvider Unit Tests — #1267 MVVM ViewModel
 */

import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderHook } from '@testing-library/react';
import { act } from 'react';

const mockMoveFolder = vi.fn().mockResolvedValue(undefined);
const mockMoveCanvas = vi.fn().mockResolvedValue(undefined);

vi.mock('@/store/folderStore', () => ({
  useFolderStore: () => ({ moveFolder: mockMoveFolder, moveCanvas: mockMoveCanvas }),
}));

vi.mock('@/lib/logger', () => ({
  logger: { error: vi.fn() },
}));

import { useDragDropProvider } from '../useDragDropProvider';
import type { DragEndEvent, DragOverEvent, DragStartEvent } from '@dnd-kit/core';

const makeOver = (id: string, data: Record<string, unknown>) =>
  ({ id, data: { current: data } }) as unknown as DragOverEvent['over'];

const makeActive = (id: string, data: Record<string, unknown>) =>
  ({ id, data: { current: data } }) as unknown as DragStartEvent['active'];

describe('useDragDropProvider', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('handleDragEnd: folder→folder calls moveFolder; self drop and circular drop are blocked', async () => {
    const { result } = renderHook(() => useDragDropProvider());

    // 1) drag start sets activeItem
    act(() => {
      result.current.handleDragStart({
        active: makeActive('f1', { item: { id: 'f1', type: 'folder', name: 'F1' } }),
      } as DragStartEvent);
    });
    expect(result.current.activeItem).toEqual({ id: 'f1', type: 'folder', name: 'F1' });

    // 2) drag over a folder updates dropTarget
    act(() => {
      result.current.handleDragOver({
        over: makeOver('f2', { type: 'folder' }),
      } as DragOverEvent);
    });
    expect(result.current.dropTarget).toEqual({ id: 'f2', type: 'folder', position: 'inside' });

    // 3) drag end: folder f1 → folder f2 → moveFolder('f1', 'f2'), state cleared
    await act(async () => {
      await result.current.handleDragEnd({
        active: makeActive('f1', { item: { id: 'f1', type: 'folder', name: 'F1' } }),
        over: makeOver('f2', { type: 'folder' }),
      } as DragEndEvent);
    });
    expect(mockMoveFolder).toHaveBeenCalledWith('f1', 'f2');
    expect(mockMoveCanvas).not.toHaveBeenCalled();
    expect(result.current.activeItem).toBeNull();
    expect(result.current.dropTarget).toBeNull();

    // 4) self drop: id == over.id → no move
    await act(async () => {
      await result.current.handleDragEnd({
        active: makeActive('f1', { item: { id: 'f1', type: 'folder', name: 'F1' } }),
        over: makeOver('f1', { type: 'folder' }),
      } as DragEndEvent);
    });
    expect(mockMoveFolder).toHaveBeenCalledTimes(1); // no extra call

    // 5) circular: folder f3 dropped into a folder whose targetParentId === f3 (resolved via folder type)
    //    folder over folder f3 → targetParentId = f3, item.id = f3 → blocked
    await act(async () => {
      await result.current.handleDragEnd({
        active: makeActive('f3', { item: { id: 'f3', type: 'folder', name: 'F3' } }),
        over: makeOver('f3', { type: 'folder' }),
      } as DragEndEvent);
    });
    expect(mockMoveFolder).toHaveBeenCalledTimes(1); // still 1
  });
});
