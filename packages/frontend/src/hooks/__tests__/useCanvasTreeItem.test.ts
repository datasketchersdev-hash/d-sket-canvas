/**
 * useCanvasTreeItem Unit Tests — #1269, EPIC #1202 Phase 1
 *
 * 검증 목록:
 * 1. paddingLeft = 12 + depth*16 + 20
 * 2. handleSelect → setSelectedCanvas + onCanvasSelect 둘 다 호출
 * 3. handleDoubleClick → navigate(`/canvas/${id}`)
 * 4. handleOpenNewTab → window.open(`/canvas/${id}`, '_blank')
 * 5. handleStartRename → editName=canvas.name, isEditing=true
 * 6. handleSaveRename — 변경된 trim 이름 → onRenameCanvas 호출 + isEditing=false
 * 7. handleSaveRename — 빈 문자열/동일 이름 → onRenameCanvas 미호출 + isEditing=false
 * 8. handleCancelRename → editName 복귀 + isEditing=false
 * 9. handleRenameKeyDown — Enter→save, Escape→cancel, 그 외→noop
 * 10. handleKeyDown — Enter/Space→handleSelect, 그 외→noop
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderHook } from '@testing-library/react';
import { act } from 'react';
import type { KeyboardEvent } from 'react';
import type * as ReactRouterDomModule from 'react-router-dom';
import type { CanvasSummary } from '@/types';

const stableT = (key: string) => key;

const mockNavigate = vi.fn();
vi.mock('react-router-dom', async () => {
  const actual = await vi.importActual<ReactRouterDomModule>('react-router-dom');
  return { ...actual, useNavigate: () => mockNavigate };
});

const mockSetSelectedCanvas = vi.fn();
vi.mock('@/store/folderStore', () => ({
  useFolderStore: () => ({ setSelectedCanvas: mockSetSelectedCanvas }),
}));

vi.mock('@dnd-kit/core', () => ({
  useDraggable: () => ({
    attributes: { 'aria-roledescription': 'draggable' },
    listeners: { onPointerDown: vi.fn() },
    setNodeRef: vi.fn(),
    isDragging: false,
  }),
}));

vi.mock('@/components/sidebar/DragDropProvider', () => ({
  useDragDropContext: () => ({ isDragging: false }),
}));

const mockOnCanvasSelect = vi.fn();
const mockOnRenameCanvas = vi.fn();
const mockOnDeleteCanvas = vi.fn();
const mockOnDuplicateCanvas = vi.fn();
const mockOnMoveCanvas = vi.fn();
const mockOnShareCanvas = vi.fn();
const mockOnExportCanvas = vi.fn();

vi.mock('@/components/sidebar/TreeContext', () => ({
  useTreeContext: () => ({
    onCanvasSelect: mockOnCanvasSelect,
    onRenameCanvas: mockOnRenameCanvas,
    onDeleteCanvas: mockOnDeleteCanvas,
    onDuplicateCanvas: mockOnDuplicateCanvas,
    onMoveCanvas: mockOnMoveCanvas,
    onShareCanvas: mockOnShareCanvas,
    onExportCanvas: mockOnExportCanvas,
  }),
}));

// Avoid unused import warning while keeping the mock typed.
void stableT;

import { useCanvasTreeItem } from '../useCanvasTreeItem';

const baseCanvas: CanvasSummary = {
  id: 'c-1',
  name: 'Original',
  thumbnailUrl: null,
  updatedAt: '2026-01-01T00:00:00.000Z',
};

function fakeKey<E extends Element>(key: string): KeyboardEvent<E> {
  return { key, preventDefault: vi.fn() } as unknown as KeyboardEvent<E>;
}

describe('useCanvasTreeItem', () => {
  beforeEach(() => {
    mockNavigate.mockClear();
    mockSetSelectedCanvas.mockClear();
    mockOnCanvasSelect.mockClear();
    mockOnRenameCanvas.mockClear();
    mockOnDeleteCanvas.mockClear();
    mockOnDuplicateCanvas.mockClear();
    mockOnMoveCanvas.mockClear();
    mockOnShareCanvas.mockClear();
    mockOnExportCanvas.mockClear();
  });

  it('exposes drag, edit, and handler surface for the canvas tree item', () => {
    const { result, rerender } = renderHook(
      ({ depth }) => useCanvasTreeItem({ canvas: baseCanvas, parentId: 'p-1', depth }),
      { initialProps: { depth: 0 } },
    );

    // 1. paddingLeft formula: 12 + depth*16 + 20
    expect(result.current.paddingLeft).toBe(32);
    rerender({ depth: 2 });
    expect(result.current.paddingLeft).toBe(64);
    rerender({ depth: 0 });

    // Drag binding passthrough.
    expect(result.current.isItemDragging).toBe(false);
    expect(typeof result.current.setDragRef).toBe('function');

    // 2. handleSelect
    act(() => result.current.handleSelect());
    expect(mockSetSelectedCanvas).toHaveBeenCalledWith('c-1');
    expect(mockOnCanvasSelect).toHaveBeenCalledWith('c-1');

    // 3. handleDoubleClick
    act(() => result.current.handleDoubleClick());
    expect(mockNavigate).toHaveBeenCalledWith('/canvas/c-1');

    // 4. handleOpenNewTab
    const openSpy = vi.spyOn(window, 'open').mockImplementation(() => null);
    act(() => result.current.handleOpenNewTab());
    expect(openSpy).toHaveBeenCalledWith('/canvas/c-1', '_blank');
    openSpy.mockRestore();

    // 5. handleStartRename → editName=canvas.name, isEditing=true
    act(() => result.current.handleStartRename());
    expect(result.current.isEditing).toBe(true);
    expect(result.current.editName).toBe('Original');

    // 6. handleSaveRename — changed trimmed name → onRename called
    act(() => result.current.setEditName('  Renamed  '));
    act(() => result.current.handleSaveRename());
    expect(mockOnRenameCanvas).toHaveBeenCalledWith('c-1', 'Renamed');
    expect(result.current.isEditing).toBe(false);

    // 7. handleSaveRename — empty / same → onRename NOT called
    mockOnRenameCanvas.mockClear();
    act(() => result.current.handleStartRename());
    act(() => result.current.setEditName('   '));
    act(() => result.current.handleSaveRename());
    expect(mockOnRenameCanvas).not.toHaveBeenCalled();
    expect(result.current.isEditing).toBe(false);

    act(() => result.current.handleStartRename());
    act(() => result.current.setEditName('Original'));
    act(() => result.current.handleSaveRename());
    expect(mockOnRenameCanvas).not.toHaveBeenCalled();
    expect(result.current.isEditing).toBe(false);

    // 8. handleCancelRename — editName reverts to canvas.name
    act(() => result.current.handleStartRename());
    act(() => result.current.setEditName('Dirty'));
    act(() => result.current.handleCancelRename());
    expect(result.current.isEditing).toBe(false);
    expect(result.current.editName).toBe('Original');

    // 9. handleRenameKeyDown — Enter/Escape branches
    act(() => result.current.handleStartRename());
    act(() => result.current.setEditName('Via Enter'));
    const enter = fakeKey<HTMLInputElement>('Enter');
    act(() => result.current.handleRenameKeyDown(enter));
    expect(enter.preventDefault).toHaveBeenCalled();
    expect(mockOnRenameCanvas).toHaveBeenCalledWith('c-1', 'Via Enter');
    expect(result.current.isEditing).toBe(false);

    mockOnRenameCanvas.mockClear();
    act(() => result.current.handleStartRename());
    act(() => result.current.setEditName('Discard'));
    const esc = fakeKey<HTMLInputElement>('Escape');
    act(() => result.current.handleRenameKeyDown(esc));
    expect(esc.preventDefault).toHaveBeenCalled();
    expect(mockOnRenameCanvas).not.toHaveBeenCalled();
    expect(result.current.isEditing).toBe(false);
    expect(result.current.editName).toBe('Original');

    // Other keys are no-ops.
    act(() => result.current.handleStartRename());
    const tab = fakeKey<HTMLInputElement>('Tab');
    act(() => result.current.handleRenameKeyDown(tab));
    expect(tab.preventDefault).not.toHaveBeenCalled();
    expect(result.current.isEditing).toBe(true);
    act(() => result.current.handleCancelRename());

    // 10. handleKeyDown (row level) — Enter/Space → handleSelect
    mockSetSelectedCanvas.mockClear();
    mockOnCanvasSelect.mockClear();
    const enterRow = fakeKey<HTMLDivElement>('Enter');
    act(() => result.current.handleKeyDown(enterRow));
    expect(enterRow.preventDefault).toHaveBeenCalled();
    expect(mockSetSelectedCanvas).toHaveBeenCalledWith('c-1');
    expect(mockOnCanvasSelect).toHaveBeenCalledWith('c-1');

    mockSetSelectedCanvas.mockClear();
    const space = fakeKey<HTMLDivElement>(' ');
    act(() => result.current.handleKeyDown(space));
    expect(mockSetSelectedCanvas).toHaveBeenCalledWith('c-1');

    mockSetSelectedCanvas.mockClear();
    const arrow = fakeKey<HTMLDivElement>('ArrowDown');
    act(() => result.current.handleKeyDown(arrow));
    expect(arrow.preventDefault).not.toHaveBeenCalled();
    expect(mockSetSelectedCanvas).not.toHaveBeenCalled();
  });
});
