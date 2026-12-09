/**
 * useFolderTree Unit Tests — #1266, EPIC #1202 Phase 1
 *
 * 검증 목록:
 * 1. 마운트 시 fetchTree(workspaceId) 호출
 * 2. fetchTree 실패 → fetchError = t('error.failedToLoad')
 * 3. handleFolderSelect → setSelectedFolder + onFolderSelect prop 둘 다 호출
 * 4. handleCanvasSelect → setSelectedCanvas + onCanvasSelect prop 둘 다 호출
 * 5. handleKeyDown — Enter on selectedCanvasId → navigate(`/canvas/${id}`)
 * 6. handleKeyDown — ArrowRight / ArrowLeft / Enter (folder) → toggleExpanded(selectedFolderId)
 * 7. handleKeyDown — Delete → onDeleteCanvas/onDeleteFolder 분기
 * 8. tree / expandedFolders / selectedFolderId / isLoading 등 store 셀렉터 passthrough
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderHook, waitFor } from '@testing-library/react';
import { act } from 'react';
import type { KeyboardEvent } from 'react';
import type * as ReactI18nextModule from 'react-i18next';
import type * as ReactRouterDomModule from 'react-router-dom';
import type { FolderTreeNode } from '@/types';

// Stable t reference — avoid re-running deps on every render so the rejected
// fetch isn't immediately overwritten by a re-mounted effect (mockRejectedValueOnce only fires once).
const stableT = (key: string) => key;
const stableTranslation = { t: stableT };
vi.mock('react-i18next', async (importOriginal) => {
  const actual = await importOriginal<typeof ReactI18nextModule>();
  return {
    ...actual,
    useTranslation: () => stableTranslation,
  };
});

const mockNavigate = vi.fn();
vi.mock('react-router-dom', async () => {
  const actual = await vi.importActual<ReactRouterDomModule>('react-router-dom');
  return { ...actual, useNavigate: () => mockNavigate };
});

const mockSetSelectedFolder = vi.fn();
const mockSetSelectedCanvas = vi.fn();
const mockToggleExpanded = vi.fn();
const mockFetchTree = vi.fn().mockResolvedValue(undefined);

const mockTree: FolderTreeNode[] = [
  { id: 'f1', name: 'F1', parentId: null, path: '/', depth: 0, position: 0, color: null, icon: null, isExpanded: false, children: [], canvases: [] },
];
const mockExpanded = new Set<string>(['f1']);
let storeSelectedFolderId: string | null = 'f1';
let storeSelectedCanvasId: string | null = null;
let storeIsLoading = false;

vi.mock('@/store/folderStore', () => ({
  useFolderStore: () => ({
    setSelectedFolder: mockSetSelectedFolder,
    setSelectedCanvas: mockSetSelectedCanvas,
    toggleExpanded: mockToggleExpanded,
    fetchTree: mockFetchTree,
  }),
  useFolderTree: () => mockTree,
  useExpandedFolders: () => mockExpanded,
  useSelectedFolderId: () => storeSelectedFolderId,
  useSelectedCanvasId: () => storeSelectedCanvasId,
  useFolderLoading: () => storeIsLoading,
}));

vi.mock('@/lib/logger', () => ({
  loggers: { api: { error: vi.fn() } },
}));

import { useFolderTree } from '../useFolderTree';

function fakeKeyEvent(key: string): KeyboardEvent<HTMLDivElement> {
  return { key, preventDefault: vi.fn() } as unknown as KeyboardEvent<HTMLDivElement>;
}

describe('useFolderTree', () => {
  beforeEach(() => {
    mockNavigate.mockClear();
    mockSetSelectedFolder.mockClear();
    mockSetSelectedCanvas.mockClear();
    mockToggleExpanded.mockClear();
    mockFetchTree.mockClear();
    mockFetchTree.mockResolvedValue(undefined);
    storeSelectedFolderId = 'f1';
    storeSelectedCanvasId = null;
    storeIsLoading = false;
  });

  it('wires store selectors, fetch effect, and selection / keyboard handlers', async () => {
    const onFolderSelect = vi.fn();
    const onCanvasSelect = vi.fn();
    const onDeleteFolder = vi.fn();
    const onDeleteCanvas = vi.fn();

    const { result } = renderHook(() =>
      useFolderTree({
        workspaceId: 'ws-1',
        onFolderSelect,
        onCanvasSelect,
        onDeleteFolder,
        onDeleteCanvas,
      }),
    );

    // 8. Store selector passthrough.
    expect(result.current.tree).toBe(mockTree);
    expect(result.current.expandedFolders).toBe(mockExpanded);
    expect(result.current.selectedFolderId).toBe('f1');
    expect(result.current.selectedCanvasId).toBe(null);
    expect(result.current.isLoading).toBe(false);
    expect(result.current.fetchError).toBe(null);
    expect(typeof result.current.t).toBe('function');

    // 1. Mount fetched the tree with the supplied workspaceId.
    await waitFor(() => expect(mockFetchTree).toHaveBeenCalledWith('ws-1'));

    // 3. handleFolderSelect → store + prop callback.
    act(() => result.current.handleFolderSelect('f-x'));
    expect(mockSetSelectedFolder).toHaveBeenCalledWith('f-x');
    expect(onFolderSelect).toHaveBeenCalledWith('f-x');

    // 4. handleCanvasSelect → store + prop callback.
    act(() => result.current.handleCanvasSelect('c-x'));
    expect(mockSetSelectedCanvas).toHaveBeenCalledWith('c-x');
    expect(onCanvasSelect).toHaveBeenCalledWith('c-x');

    // handleKeyDown reads ref.current.querySelectorAll([data-tree-item]); in
    // hook tests there is no real DOM so we stub a minimal Element-shape.
    const stubTreeEl = (ref: React.RefObject<HTMLDivElement>) => {
      (ref as React.MutableRefObject<HTMLDivElement>).current = {
        querySelectorAll: () =>
          [{ focus: vi.fn() }, { focus: vi.fn() }] as unknown as NodeListOf<Element>,
      } as unknown as HTMLDivElement;
    };

    // 6. ArrowRight / ArrowLeft / Enter(no canvas) → toggleExpanded(selectedFolderId)
    stubTreeEl(result.current.treeRef);
    act(() => result.current.handleKeyDown(fakeKeyEvent('ArrowRight')));
    act(() => result.current.handleKeyDown(fakeKeyEvent('ArrowLeft')));
    act(() => result.current.handleKeyDown(fakeKeyEvent('Enter')));
    expect(mockToggleExpanded).toHaveBeenCalledTimes(3);
    expect(mockToggleExpanded).toHaveBeenNthCalledWith(1, 'f1');

    // 5. Enter while a canvas is selected → navigate
    storeSelectedCanvasId = 'c-9';
    const { result: r2 } = renderHook(() =>
      useFolderTree({ workspaceId: 'ws-1', onDeleteFolder, onDeleteCanvas }),
    );
    stubTreeEl(r2.current.treeRef);
    act(() => r2.current.handleKeyDown(fakeKeyEvent('Enter')));
    expect(mockNavigate).toHaveBeenCalledWith('/canvas/c-9');

    // 7. Delete → onDeleteCanvas (canvas selected) vs onDeleteFolder (folder selected)
    act(() => r2.current.handleKeyDown(fakeKeyEvent('Delete')));
    expect(onDeleteCanvas).toHaveBeenCalledWith('c-9');
    expect(onDeleteFolder).not.toHaveBeenCalled();

    storeSelectedCanvasId = null;
    storeSelectedFolderId = 'f-only';
    const { result: r3 } = renderHook(() =>
      useFolderTree({ workspaceId: 'ws-1', onDeleteFolder, onDeleteCanvas }),
    );
    stubTreeEl(r3.current.treeRef);
    act(() => r3.current.handleKeyDown(fakeKeyEvent('Delete')));
    expect(onDeleteFolder).toHaveBeenCalledWith('f-only');
  });

  it('captures fetch failures into fetchError = t("error.failedToLoad")', async () => {
    mockFetchTree.mockRejectedValueOnce(new Error('boom'));
    const { result } = renderHook(() =>
      useFolderTree({ workspaceId: 'ws-err' }),
    );
    await waitFor(() => expect(result.current.fetchError).toBe('error.failedToLoad'));
  });
});
