/**
 * canvasStore 슬라이스 공통 타입
 */

import type { StoreApi } from 'zustand';
import type {
  Viewport,
  NodeChange,
  EdgeChange,
} from '@xyflow/react';

import type {
  CanvasNode,
  CanvasEdge,
  CanvasSettings,
  Operation,
  OperationType,
  Conflict,
  HistoryEntry,
} from '@/types';

// ---------------------------------------------------------------------------
// Shared sub-types
// ---------------------------------------------------------------------------

export interface ClipboardData {
  nodes: CanvasNode[];
  edges: CanvasEdge[];
}

export interface CanvasDeletion {
  canvasId: string | null;
  visit: symbol;
  historyId: string;
  count: number;
}

// ---------------------------------------------------------------------------
// State
// ---------------------------------------------------------------------------

export interface CanvasState {
  canvasId: string | null;
  canvasName: string;
  nodes: CanvasNode[];
  edges: CanvasEdge[];
  viewport: Viewport;
  settings: CanvasSettings;
  clipboard: ClipboardData | null;
  selectedNodeIds: string[];
  selectedEdgeIds: string[];
  isLoading: boolean;
  isSaving: boolean;
  lastSavedAt: string | null;
  isDirty: boolean;
  canUndo: boolean;
  canRedo: boolean;
}

// ---------------------------------------------------------------------------
// Action interfaces per slice
// ---------------------------------------------------------------------------

export interface CrudActions {
  setCanvas: (
    canvasId: string,
    name: string,
    nodes: CanvasNode[],
    edges: CanvasEdge[],
    viewport: Viewport,
    settings: CanvasSettings,
  ) => void;
  clearCanvas: () => void;
  setCanvasName: (name: string) => void;

  addNode: (node: Omit<CanvasNode, 'id'> & { id?: string }) => string;
  addNodes: (nodes: Array<Omit<CanvasNode, 'id'> & { id?: string }>) => string[];
  /**
   * @param opts.source  'user' (default) — stamps _editedAt for stale-detection.
   *                     'ai'             — skips _editedAt so AI's own writes don't
   *                                        self-invalidate on the next structuring round (#1122).
   */
  updateNode: (nodeId: string, updates: Partial<CanvasNode>, opts?: { source?: 'user' | 'ai' | 'measurement' }) => void;
  deleteNode: (nodeId: string) => void;
  deleteNodes: (nodeIds: string[]) => void;
  deleteElements: (nodeIds: string[], edgeIds: string[]) => CanvasDeletion | null;
  restoreDeletedElements: (deletion: CanvasDeletion) => void;
  onNodesChange: (changes: NodeChange[]) => void;
  duplicateNodes: (nodeIds: string[]) => string[];

  addEdge: (edge: Omit<CanvasEdge, 'id'> & { id?: string }) => string;
  updateEdge: (edgeId: string, updates: Partial<CanvasEdge>) => void;
  deleteEdge: (edgeId: string) => void;
  deleteEdges: (edgeIds: string[]) => void;
  onEdgesChange: (changes: EdgeChange[]) => void;

  selectNodes: (nodeIds: string[], append?: boolean) => void;
  selectEdges: (edgeIds: string[], append?: boolean) => void;
  clearSelection: () => void;
  selectAll: () => void;

  setViewport: (viewport: Partial<Viewport>) => void;
  updateSettings: (settings: Partial<CanvasSettings>) => void;

  // Status
  setLoading: (isLoading: boolean) => void;
  setSaving: (isSaving: boolean) => void;
  setLastSavedAt: (timestamp: string) => void;
  setDirty: (isDirty: boolean) => void;
}

export interface ClipboardActions {
  copyToClipboard: (nodeIds: string[], edgeIds: string[]) => void;
  pasteFromClipboard: (offsetX?: number, offsetY?: number) => string[];
}

export interface HistoryActions {
  undo: () => void;
  redo: () => void;
  clearHistory: () => void;
  applyHistoryEntry: (entry: HistoryEntry, direction: 'undo' | 'redo') => void;
}

export interface SyncActions {
  applyRemoteOperation: (operation: Operation) => void;
  createLocalOperation: (type: OperationType, target: string, data: unknown) => Operation;
  handleConflict: (conflict: Conflict) => void;
}

// ---------------------------------------------------------------------------
// Combined store type
// ---------------------------------------------------------------------------

export type CanvasStore = CanvasState & CrudActions & ClipboardActions & HistoryActions & SyncActions;

// ---------------------------------------------------------------------------
// Slice creator signature
// ---------------------------------------------------------------------------

/**
 * devtools 미들웨어가 추가하는 3번째 인자(action name)를 포함한 set 시그니처.
 * StoreApi['setState']는 2인자만 허용하므로 직접 정의합니다.
 */
export type SliceSet = {
  (
    partial: CanvasStore | Partial<CanvasStore> | ((state: CanvasStore) => CanvasStore | Partial<CanvasStore>),
    replace?: boolean,
    action?: string,
  ): void;
};
export type SliceGet = StoreApi<CanvasStore>['getState'];
