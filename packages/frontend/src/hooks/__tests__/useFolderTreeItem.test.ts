/**
 * useFolderTreeItem Unit Tests — #1268, EPIC #1202 Phase 1
 *
 * 검증 목록:
 * 1. 초기 상태 — isEditing=false, editName=folder.name
 * 2. handleStartRename — isEditing=true
 * 3. handleCancelRename — isEditing=false, editName 원복
 * 4. handleToggleExpand — toggleExpanded 호출 확인
 * 5. paddingLeft / hasChildren 파생값
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderHook } from '@testing-library/react';
import { act } from 'react';
import type { FolderTreeNode } from '@/types';

// ── dnd-kit mocks ─────────────────────────────────────────────────────────────

vi.mock('@dnd-kit/core', () => ({
  useDraggable: vi.fn(() => ({
    attributes: {},
    listeners: {},
    setNodeRef: vi.fn(),
    isDragging: false,
  })),
  useDroppable: vi.fn(() => ({
    setNodeRef: vi.fn(),
    isOver: false,
  })),
}));

// ── store mocks ───────────────────────────────────────────────────────────────

const mockToggleExpanded = vi.fn();
const mockUpdateFolder = vi.fn();

vi.mock('@/store/folderStore', () => ({
  useFolderStore: vi.fn(() => ({
    toggleExpanded: mockToggleExpanded,
    updateFolder: mockUpdateFolder,
  })),
  useIsFolderExpanded: vi.fn(() => false),
}));

// ── context mocks ─────────────────────────────────────────────────────────────

vi.mock('@/components/sidebar/DragDropProvider', () => ({
  useDragDropContext: vi.fn(() => ({
    isDragging: false,
    dropTarget: null,
  })),
}));

vi.mock('@/components/sidebar/TreeContext', () => ({
  useTreeContext: vi.fn(() => ({
    onFolderSelect: vi.fn(),
    onCreateFolder: vi.fn(),
    onCreateCanvas: vi.fn(),
    onDeleteFolder: vi.fn(),
    onMoveFolder: vi.fn(),
  })),
}));

import { useFolderTreeItem } from '../useFolderTreeItem';

// ── helpers ───────────────────────────────────────────────────────────────────

function makeFolder(overrides: Partial<FolderTreeNode> = {}): FolderTreeNode {
  return {
    id: 'f1',
    name: 'My Folder',
    parentId: null,
    color: null,
    icon: undefined,
    children: [],
    canvases: [],
    canvasCount: 0,
    ...overrides,
  };
}

// ── tests ─────────────────────────────────────────────────────────────────────

describe('useFolderTreeItem', () => {
  beforeEach(() => {
    mockToggleExpanded.mockClear();
    mockUpdateFolder.mockClear();
  });

  it('초기 상태 — isEditing=false, editName=folder.name', () => {
    const folder = makeFolder({ name: 'Work' });
    const { result } = renderHook(() => useFolderTreeItem({ folder, depth: 0 }));
    expect(result.current.isEditing).toBe(false);
    expect(result.current.editName).toBe('Work');
  });

  it('handleStartRename — isEditing=true로 변경', () => {
    const { result } = renderHook(() => useFolderTreeItem({ folder: makeFolder(), depth: 0 }));
    act(() => { result.current.handleStartRename(); });
    expect(result.current.isEditing).toBe(true);
  });

  it('handleCancelRename — isEditing=false, editName 원복', () => {
    const folder = makeFolder({ name: 'Original' });
    const { result } = renderHook(() => useFolderTreeItem({ folder, depth: 0 }));
    // Start rename and change name
    act(() => { result.current.handleStartRename(); });
    act(() => { result.current.setEditName('Changed'); });
    expect(result.current.editName).toBe('Changed');
    // Cancel
    act(() => { result.current.handleCancelRename(); });
    expect(result.current.isEditing).toBe(false);
    expect(result.current.editName).toBe('Original');
  });

  it('handleToggleExpand — toggleExpanded(folder.id) 호출', () => {
    const folder = makeFolder({ id: 'folder-abc' });
    const { result } = renderHook(() => useFolderTreeItem({ folder, depth: 0 }));
    const fakeEvent = { stopPropagation: vi.fn() } as unknown as React.MouseEvent;
    act(() => { result.current.handleToggleExpand(fakeEvent); });
    expect(fakeEvent.stopPropagation).toHaveBeenCalled();
    expect(mockToggleExpanded).toHaveBeenCalledWith('folder-abc');
  });

  it('paddingLeft = 12 + depth * 16', () => {
    const { result } = renderHook(() => useFolderTreeItem({ folder: makeFolder(), depth: 3 }));
    expect(result.current.paddingLeft).toBe(12 + 3 * 16); // 60
  });

  it('hasChildren = true when children exist', () => {
    const folder = makeFolder({ children: [makeFolder({ id: 'child' })] });
    const { result } = renderHook(() => useFolderTreeItem({ folder, depth: 0 }));
    expect(result.current.hasChildren).toBe(true);
  });

  it('hasChildren = false when no children and no canvases', () => {
    const { result } = renderHook(() => useFolderTreeItem({ folder: makeFolder(), depth: 0 }));
    expect(result.current.hasChildren).toBe(false);
  });
});
