/**
 * useMoveFolderDialog Unit Tests — #1265, EPIC #1202 Phase 1
 *
 * 검증 목록:
 * 1. 초기 상태 — selectedParentId, isRootSelected, disabledIds
 * 2. handleSelectRoot — selectedParentId → null, isRootSelected → true
 * 3. handleToggleExpand — expandedIds 토글 (add / remove)
 * 4. disabledIds — itemType=canvas 이면 빈 Set
 * 5. disabledIds — itemType=folder 이면 자신 포함
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderHook } from '@testing-library/react';
import { act } from 'react';
import type { FolderTreeNode } from '@/types';

// ── store mocks ───────────────────────────────────────────────────────────────

const mockFetchTree = vi.fn();
const mockMoveFolder = vi.fn();
const mockMoveCanvas = vi.fn();
const mockSetError = vi.fn();

const mockStoreState = {
  moveFolder: mockMoveFolder,
  moveCanvas: mockMoveCanvas,
  fetchTree: mockFetchTree,
  isLoading: false,
  error: null,
  setError: mockSetError,
};

vi.mock('@/store/folderStore', () => ({
  useFolderStore: vi.fn(() => mockStoreState),
  useFolderTree: vi.fn(() => []),
}));

vi.mock('@/store/permissionStore', () => ({
  useCurrentWorkspace: vi.fn(() => ({ id: 'ws-1' })),
}));

import { useMoveFolderDialog } from '../useMoveFolderDialog';
import { useFolderTree } from '@/store/folderStore';

// ── helpers ───────────────────────────────────────────────────────────────────

function makeFolder(id: string, children: FolderTreeNode[] = []): FolderTreeNode {
  return { id, name: `Folder ${id}`, children, parentId: null, color: null, canvasCount: 0 };
}

const BASE_PARAMS = {
  isOpen: true,
  onClose: vi.fn(),
  itemId: 'item-1',
  itemType: 'canvas' as const,
  currentParentId: null,
};

// ── tests ─────────────────────────────────────────────────────────────────────

describe('useMoveFolderDialog', () => {
  beforeEach(() => {
    vi.mocked(useFolderTree).mockReturnValue([]);
    mockSetError.mockClear();
    mockFetchTree.mockClear();
  });

  it('초기 selectedParentId = currentParentId, isRootSelected = true (currentParentId=null)', () => {
    const { result } = renderHook(() => useMoveFolderDialog({ ...BASE_PARAMS, currentParentId: null }));
    expect(result.current.selectedParentId).toBeNull();
    expect(result.current.isRootSelected).toBe(true);
  });

  it('handleSelectRoot → selectedParentId = null, isRootSelected = true', () => {
    const { result } = renderHook(() => useMoveFolderDialog({ ...BASE_PARAMS, currentParentId: 'folder-1' }));
    act(() => { result.current.handleSelectRoot(); });
    expect(result.current.selectedParentId).toBeNull();
    expect(result.current.isRootSelected).toBe(true);
  });

  it('handleToggleExpand — 처음 호출 시 expandedIds에 추가', () => {
    const { result } = renderHook(() => useMoveFolderDialog(BASE_PARAMS));
    expect(result.current.expandedIds.has('folder-x')).toBe(false);
    act(() => { result.current.handleToggleExpand('folder-x'); });
    expect(result.current.expandedIds.has('folder-x')).toBe(true);
  });

  it('handleToggleExpand — 두 번째 호출 시 expandedIds에서 제거', () => {
    const { result } = renderHook(() => useMoveFolderDialog(BASE_PARAMS));
    act(() => { result.current.handleToggleExpand('folder-x'); });
    act(() => { result.current.handleToggleExpand('folder-x'); });
    expect(result.current.expandedIds.has('folder-x')).toBe(false);
  });

  it('itemType=canvas → disabledIds 빈 Set', () => {
    vi.mocked(useFolderTree).mockReturnValue([makeFolder('f1'), makeFolder('f2')]);
    const { result } = renderHook(() => useMoveFolderDialog({ ...BASE_PARAMS, itemType: 'canvas' }));
    expect(result.current.disabledIds.size).toBe(0);
  });

  it('itemType=folder → disabledIds에 자신 포함', () => {
    const child = makeFolder('child-1');
    const folder = makeFolder('item-1', [child]);
    vi.mocked(useFolderTree).mockReturnValue([folder]);
    const { result } = renderHook(() =>
      useMoveFolderDialog({ ...BASE_PARAMS, itemType: 'folder', itemId: 'item-1' }),
    );
    expect(result.current.disabledIds.has('item-1')).toBe(true);
    expect(result.current.disabledIds.has('child-1')).toBe(true);
  });
});
