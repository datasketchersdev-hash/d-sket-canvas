/**
 * Canvas Store — 슬라이스 조합
 *
 * 각 슬라이스는 store/canvas/ 디렉토리에 분리:
 *   - crudSlice:      노드/엣지 CRUD + 셀렉션 + 뷰포트 + 설정 + 협업 + 상태
 *   - clipboardSlice: 복사/붙여넣기
 *   - historySlice:   undo/redo + applyHistoryEntry
 *   - syncSlice:      실시간 협업 동기화
 */

import { createWithEqualityFn } from 'zustand/traditional';
import { devtools, subscribeWithSelector } from 'zustand/middleware';
import { shallow } from 'zustand/shallow';
import type { Viewport } from '@xyflow/react';

import type { CanvasSettings } from '@/types';
import { useHistoryStore } from './historyStore';
import { useSelectionStore } from './selectionStore';

import {
  createCrudSlice,
  createClipboardSlice,
  createHistorySlice,
  createSyncSlice,
  type CanvasStore,
  type CanvasState,
} from './canvas';

// Re-export for consumers
export { setSkipHistory } from './canvas';
export type { ClipboardData } from './canvas';

// ---------------------------------------------------------------------------
// Defaults & initial state
// ---------------------------------------------------------------------------

const defaultSettings: CanvasSettings = {
  gridEnabled: true,
  snapToGrid: true,
  gridSize: 20,
  showMinimap: false,
};

const defaultViewport: Viewport = { x: 0, y: 0, zoom: 1 };

const initialState: CanvasState = {
  canvasId: null,
  canvasName: 'Untitled Canvas',
  nodes: [],
  edges: [],
  viewport: defaultViewport,
  settings: defaultSettings,
  clipboard: null,
  selectedNodeIds: [],
  selectedEdgeIds: [],
  isLoading: false,
  isSaving: false,
  lastSavedAt: null,
  isDirty: false,
  canUndo: false,
  canRedo: false,
};

// ---------------------------------------------------------------------------
// Store
// ---------------------------------------------------------------------------

export const useCanvasStore = createWithEqualityFn<CanvasStore>()(
  devtools(
    subscribeWithSelector((set, get) => ({
      ...initialState,
      ...createCrudSlice(set, get),
      ...createClipboardSlice(set, get),
      ...createHistorySlice(set, get),
      ...createSyncSlice(set, get),
    })),
    { name: 'canvas-store' },
  ),
  shallow,
);

// ---------------------------------------------------------------------------
// Selector hooks
// ---------------------------------------------------------------------------

export const useCanvasNodes = () => useCanvasStore((state) => state.nodes);
export const useCanvasEdges = () => useCanvasStore((state) => state.edges);
export const useCanvasViewport = () => useCanvasStore((state) => state.viewport);
export const useCanvasSettings = () => useCanvasStore((state) => state.settings);

export const useIsDirty = () => useCanvasStore((state) => state.isDirty);
export const useCanUndo = () => useCanvasStore((state) => state.canUndo);
export const useCanRedo = () => useCanvasStore((state) => state.canRedo);

export const useCanvasActions = () =>
  useCanvasStore(
    (state) => ({
      addNode: state.addNode,
      addNodes: state.addNodes,
      updateNode: state.updateNode,
      deleteNode: state.deleteNode,
      deleteNodes: state.deleteNodes,
      onNodesChange: state.onNodesChange,
      duplicateNodes: state.duplicateNodes,
      addEdge: state.addEdge,
      updateEdge: state.updateEdge,
      deleteEdge: state.deleteEdge,
      deleteEdges: state.deleteEdges,
      onEdgesChange: state.onEdgesChange,
    }),
    shallow,
  );

export const useCanvasSelection = () => {
  const selectedNodeIds = useSelectionStore((s) => s.selectedNodeIds);
  const selectedEdgeIds = useSelectionStore((s) => s.selectedEdgeIds);
  const actions = useCanvasStore(
    (state) => ({
      selectNodes: state.selectNodes,
      selectEdges: state.selectEdges,
      clearSelection: state.clearSelection,
      selectAll: state.selectAll,
    }),
    shallow,
  );
  return { selectedNodeIds, selectedEdgeIds, ...actions };
};

export const useCanvasViewportState = () =>
  useCanvasStore(
    (state) => ({ viewport: state.viewport, setViewport: state.setViewport }),
    shallow,
  );

export const useCanvasHistory = () =>
  useCanvasStore(
    (state) => ({
      canUndo: state.canUndo,
      canRedo: state.canRedo,
      undo: state.undo,
      redo: state.redo,
      clearHistory: state.clearHistory,
    }),
    shallow,
  );

export const useCanvasStatus = () =>
  useCanvasStore(
    (state) => ({
      isLoading: state.isLoading,
      isSaving: state.isSaving,
      lastSavedAt: state.lastSavedAt,
      isDirty: state.isDirty,
      setLoading: state.setLoading,
      setSaving: state.setSaving,
      setLastSavedAt: state.setLastSavedAt,
      setDirty: state.setDirty,
    }),
    shallow,
  );

export const useCanvasMeta = () =>
  useCanvasStore(
    (state) => ({
      canvasId: state.canvasId,
      canvasName: state.canvasName,
      settings: state.settings,
      setCanvas: state.setCanvas,
      clearCanvas: state.clearCanvas,
      setCanvasName: state.setCanvasName,
      updateSettings: state.updateSettings,
    }),
    shallow,
  );

export const useNode = (nodeId: string) =>
  useCanvasStore((state) => state.nodes.find((n) => n.id === nodeId));

export const useEdge = (edgeId: string) =>
  useCanvasStore((state) => state.edges.find((e) => e.id === edgeId));

export const useNodesByIds = (nodeIds: string[]) => {
  return useCanvasStore(
    (state) => {
      const nodeIdSet = new Set(nodeIds);
      return state.nodes.filter((n) => nodeIdSet.has(n.id));
    },
    (a, b) => {
      if (a.length !== b.length) return false;
      return a.every((node, i) => node.id === b[i]?.id && node === b[i]);
    },
  );
};

export const useEdgesByIds = (edgeIds: string[]) => {
  return useCanvasStore(
    (state) => {
      const edgeIdSet = new Set(edgeIds);
      return state.edges.filter((e) => edgeIdSet.has(e.id));
    },
    (a, b) => {
      if (a.length !== b.length) return false;
      return a.every((edge, i) => edge.id === b[i]?.id && edge === b[i]);
    },
  );
};

// #184: Keep canvasStore.canUndo / canRedo in sync with historyStore
useHistoryStore.subscribe(
  (state) => ({
    undoLen: state.undoStack.length,
    redoLen: state.redoStack.length,
    hasPending: state._pushDebounceTimer !== null,
  }),
  ({ undoLen, redoLen, hasPending }) => {
    useCanvasStore.setState({
      canUndo: undoLen > 0 || hasPending,
      canRedo: redoLen > 0,
    });
  },
  { equalityFn: shallow },
);

export const useNodesCount = () => useCanvasStore((state) => state.nodes.length);
export const useEdgesCount = () => useCanvasStore((state) => state.edges.length);

export const useCanvasName = () => useCanvasStore((state) => state.canvasName);
export const useCanvasLoading = () => useCanvasStore((state) => state.isLoading);

export const useCanvasClipboard = () =>
  useCanvasStore(
    (state) => ({
      copyToClipboard: state.copyToClipboard,
      pasteFromClipboard: state.pasteFromClipboard,
    }),
    shallow,
  );
