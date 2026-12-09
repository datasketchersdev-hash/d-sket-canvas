/**
 * CRUD 슬라이스 — 캔버스/노드/엣지 CRUD + 셀렉션 + 뷰포트 + 설정 + 협업 + 상태
 */

import {
  applyNodeChanges,
  applyEdgeChanges,
} from '@xyflow/react';

import type { CanvasNode, CanvasEdge, CanvasSettings } from '@/types';
import { generateId } from '@/lib/utils';
import { loggers } from '@/lib/logger';
import { useSelectionStore } from '../selectionStore';
import { useHistoryStore } from '../historyStore';

import type { CrudActions, SliceSet, SliceGet } from './types';
import { recordHistoryEntry } from './shared';
import { removeCanvasElements, restoreCanvasElements, type CanvasElements } from './elementChanges';

const log = loggers.canvas;

const defaultSettings: CanvasSettings = {
  gridEnabled: true,
  snapToGrid: true,
  gridSize: 20,
  showMinimap: false,
};

export function createCrudSlice(set: SliceSet, get: SliceGet): CrudActions {
  let visit = Symbol();

  return {
    // --- Canvas ops ---
    setCanvas: (canvasId, name, nodes, edges, viewport, settings) => {
      visit = Symbol();
      useSelectionStore.getState()._clearAll();
      set(
        {
          canvasId,
          canvasName: name,
          nodes,
          edges,
          viewport,
          settings: { ...defaultSettings, ...settings },
          selectedNodeIds: [],
          selectedEdgeIds: [],
          isLoading: false,
          isDirty: false,
          canUndo: false,
          canRedo: false,
        },
        false,
        'setCanvas',
      );
    },

    clearCanvas: () => {
      visit = Symbol();
      useSelectionStore.getState()._clearAll();
      set(
        {
          canvasId: null,
          canvasName: 'Untitled Canvas',
          nodes: [],
          edges: [],
          viewport: { x: 0, y: 0, zoom: 1 },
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
        },
        false,
        'clearCanvas',
      );
    },

    setCanvasName: (name) =>
      set({ canvasName: name, isDirty: true }, false, 'setCanvasName'),

    // --- Node ops ---
    addNode: (node) => {
      if (!node) {
        log.warn('[FE-CANVAS-CRASH-001] addNode called with null/undefined — skipping');
        return '';
      }
      const id = node.id ?? generateId();
      const newNode: CanvasNode = {
        ...node,
        id,
        zIndex: node.type === 'group' ? -1 : (node.zIndex ?? 0),
      };

      const state = get();
      const newNodes = newNode.type === 'group'
        ? [newNode, ...state.nodes]
        : [...state.nodes, newNode];

      set({ nodes: newNodes, isDirty: true }, false, 'addNode');

      // #763: recordHistoryEntry 헬퍼 사용
      recordHistoryEntry({
        type: 'node:create',
        description: `Added ${newNode.type || 'node'} node`,
        data: { before: null, after: newNode, affectedIds: [id] },
      });
      return id;
    },

    addNodes: (nodes) => {
      const newNodes: CanvasNode[] = nodes
        .filter(Boolean)
        .map((node) => {
          const id = node.id ?? generateId();
          return {
            ...node,
            id,
            zIndex: node.type === 'group' ? -1 : (node.zIndex ?? 0),
          };
        });

      if (newNodes.length === 0) return [];

      const state = get();
      const groupNodes = newNodes.filter((node) => node.type === 'group');
      const regularNodes = newNodes.filter((node) => node.type !== 'group');
      set(
        { nodes: [...groupNodes, ...state.nodes, ...regularNodes], isDirty: true },
        false,
        'addNodes',
      );

      recordHistoryEntry({
        type: newNodes.length > 1 ? 'batch' : 'node:create',
        description: newNodes.length > 1
          ? `Added ${newNodes.length} nodes`
          : `Added ${newNodes[0]?.type || 'node'} node`,
        data: { before: null, after: newNodes, affectedIds: newNodes.map((node) => node.id) },
      });

      return newNodes.map((node) => node.id);
    },

    updateNode: (nodeId, updates, opts) => {
      const state = get();
      const oldNode = state.nodes.find((n) => n.id === nodeId);

      // DOM overflow sizing changes display geometry only. Keep real edits dirty.
      if (opts?.source === 'measurement' && updates.style &&
          Object.keys(updates).every(key => key === 'style')) {
        set(state => ({
          nodes: state.nodes.map(node => node.id === nodeId
            ? { ...node, style: { ...node.style, ...updates.style } } : node),
        }), false, 'measureNode');
        return;
      }

      // #1096: Stamp _editedAt for stale LLM detection — user edits only.
      // #1122: AI writes (source:'ai') skip _editedAt so they don't self-invalidate
      //        on the next structuring round.
      const now = Date.now();
      const isAiSource = opts?.source === 'ai';

      set(
        (state) => ({
          nodes: state.nodes.map((node) =>
            node.id === nodeId
              ? {
                  ...node,
                  ...updates,
                  data: {
                    ...node.data,
                    ...(updates.data ?? {}),
                    ...(isAiSource
                      ? { _aiEditedAt: now }
                      : { _editedAt: now }),
                  },
                }
              : node,
          ),
          isDirty: true,
        }),
        false,
        'updateNode',
      );

      // #763: recordHistoryEntry 헬퍼 사용
      recordHistoryEntry({
        type: 'node:update',
        description: `Updated ${oldNode?.type || 'node'} node`,
        data: { before: oldNode, after: get().nodes.find((n) => n.id === nodeId), affectedIds: [nodeId] },
      });
    },

    deleteNode: (nodeId) => {
      get().deleteNodes([nodeId]);
    },

    deleteNodes: (nodeIds) => {
      const state = get();
      const deletedNodes = state.nodes.filter((node) => nodeIds.includes(node.id));
      const deletedEdges = state.edges.filter(
        (edge) => nodeIds.includes(edge.source) || nodeIds.includes(edge.target),
      );

      const prevSelectedNodeIds = useSelectionStore.getState().selectedNodeIds;
      const nextSelectedNodeIds = prevSelectedNodeIds.filter((id) => !nodeIds.includes(id));
      useSelectionStore.getState()._setSelectedNodeIds(nextSelectedNodeIds);

      set(
        (state) => ({
          nodes: state.nodes.filter((node) => !nodeIds.includes(node.id)),
          edges: state.edges.filter(
            (edge) => !nodeIds.includes(edge.source) && !nodeIds.includes(edge.target),
          ),
          selectedNodeIds: nextSelectedNodeIds,
          isDirty: true,
        }),
        false,
        'deleteNodes',
      );

      // #763: recordHistoryEntry 헬퍼 사용
      recordHistoryEntry({
        type: nodeIds.length > 1 ? 'batch' : 'node:delete',
        description: nodeIds.length > 1
          ? `Deleted ${nodeIds.length} nodes`
          : `Deleted ${deletedNodes[0]?.type || 'node'} node`,
        data: { before: { nodes: deletedNodes, edges: deletedEdges }, after: null, affectedIds: nodeIds },
      });
    },

    deleteElements: (nodeIds, edgeIds) => {
      const state = get();
      const selectedNodeIds = new Set(nodeIds);
      const selectedEdgeIds = new Set(edgeIds);
      const nodes = state.nodes.filter((node) => selectedNodeIds.has(node.id));
      const removedNodeIds = new Set(nodes.map((node) => node.id));
      const edges = state.edges.filter((edge) =>
        selectedEdgeIds.has(edge.id) || removedNodeIds.has(edge.source) || removedNodeIds.has(edge.target),
      );
      const count = nodes.length + edges.filter((edge) => selectedEdgeIds.has(edge.id)).length;
      if (!count) return null;

      removeCanvasElements(state, set, { nodes, edges });
      const historyId = recordHistoryEntry({
        type: 'batch',
        description: `Deleted ${count} items`,
        data: {
          before: { nodes, edges },
          after: null,
          affectedIds: [...nodes, ...edges].map((item) => item.id),
          graphChange: 'delete',
        },
      }, true);
      return historyId ? { canvasId: state.canvasId, visit, historyId, count } : null;
    },

    restoreDeletedElements: (deletion) => {
      const state = get();
      if (deletion.visit !== visit || deletion.canvasId !== state.canvasId) return;

      const { undoStack } = useHistoryStore.getState();
      const entry = undoStack.find(({ id }) => id === deletion.historyId);
      if (entry?.data.graphChange !== 'delete') return;

      const { nodes, edges } = restoreCanvasElements(state, set, entry.data.before as CanvasElements);
      if (!nodes.length && !edges.length) return;

      recordHistoryEntry({
        type: 'batch',
        description: `Restored ${nodes.length + edges.length} items`,
        data: {
          before: null,
          after: { nodes, edges },
          affectedIds: [...nodes, ...edges].map((item) => item.id),
          graphChange: 'restore',
        },
      }, true);
    },

    onNodesChange: (changes) => {
      const hasSignificantChange = changes.some(
        (change) =>
          change.type === 'position' ||
          // Initial React Flow measurement is presentation state, not an edit.
          (change.type === 'dimensions' && change.resizing === true) ||
          change.type === 'remove' ||
          change.type === 'add',
      );
      const hasSelectionChange = changes.some((c) => c.type === 'select');

      // #1082: Compute selectedIds before set() to update both stores atomically
      // within a single React batch, avoiding intermediate renders with stale selection.
      let selectedIds: string[] | undefined;
      if (hasSelectionChange) {
        const newNodes = applyNodeChanges(changes, get().nodes) as CanvasNode[];
        selectedIds = newNodes.filter((n) => n.selected).map((n) => n.id);
        useSelectionStore.getState()._setSelectedNodeIds(selectedIds);
      }

      set(
        (state) => {
          const newNodes = applyNodeChanges(changes, state.nodes) as CanvasNode[];
          return {
            nodes: newNodes,
            isDirty: hasSignificantChange ? true : state.isDirty,
            ...(selectedIds !== undefined ? { selectedNodeIds: selectedIds } : {}),
          };
        },
        false,
        'onNodesChange',
      );
    },

    duplicateNodes: (nodeIds) => {
      // #1085: Use functional update to read fresh state, avoiding stale closure
      const newIds: string[] = [];
      const idMap = new Map<string, string>();
      let newNodesForHistory: CanvasNode[] = [];
      let newEdgesForHistory: CanvasEdge[] = [];

      useSelectionStore.getState()._setSelectedNodeIds([]);
      useSelectionStore.getState()._setSelectedEdgeIds([]);

      set(
        (state) => {
          const nodesToDuplicate = state.nodes.filter((n) => nodeIds.includes(n.id));

          const newNodes = nodesToDuplicate.map((node) => {
            const newId = generateId();
            idMap.set(node.id, newId);
            newIds.push(newId);
            return { ...node, id: newId, position: { x: node.position.x + 20, y: node.position.y + 20 }, selected: true };
          });

          const edgesToDuplicate = state.edges.filter(
            (e) => nodeIds.includes(e.source) && nodeIds.includes(e.target),
          );
          const newEdges = edgesToDuplicate.map((edge) => ({
            ...edge,
            id: generateId(),
            source: idMap.get(edge.source) || edge.source,
            target: idMap.get(edge.target) || edge.target,
          }));

          const updatedNodes = state.nodes.map((n) => ({ ...n, selected: false }));

          newNodesForHistory = newNodes;
          newEdgesForHistory = newEdges;

          return {
            nodes: [...updatedNodes, ...newNodes],
            edges: [...state.edges, ...newEdges],
            selectedNodeIds: newIds,
            isDirty: true,
          };
        },
        false,
        'duplicateNodes',
      );

      useSelectionStore.getState()._setSelectedNodeIds(newIds);

      // #763: recordHistoryEntry 헬퍼 사용
      recordHistoryEntry({
        type: 'batch',
        description: `Duplicated ${newNodesForHistory.length} nodes`,
        data: { before: null, after: { nodes: newNodesForHistory, edges: newEdgesForHistory }, affectedIds: newIds },
      });
      return newIds;
    },

    // --- Edge ops ---
    addEdge: (edge) => {
      const id = edge.id ?? generateId();
      const newEdge: CanvasEdge = { ...edge, id };

      set(
        (state) => ({ edges: [...state.edges, newEdge], isDirty: true }),
        false,
        'addEdge',
      );

      // #763: recordHistoryEntry 헬퍼 사용
      recordHistoryEntry({
        type: 'edge:create',
        description: 'Created connection',
        data: { before: null, after: newEdge, affectedIds: [id] },
      });
      return id;
    },

    updateEdge: (edgeId, updates) => {
      const state = get();
      const oldEdge = state.edges.find((e) => e.id === edgeId);

      set(
        (state) => ({
          edges: state.edges.map((edge) =>
            edge.id === edgeId ? { ...edge, ...updates } : edge,
          ),
          isDirty: true,
        }),
        false,
        'updateEdge',
      );

      // #763: recordHistoryEntry 헬퍼 사용
      recordHistoryEntry({
        type: 'edge:update',
        description: 'Updated connection',
        data: { before: oldEdge, after: get().edges.find((e) => e.id === edgeId), affectedIds: [edgeId] },
      });
    },

    deleteEdge: (edgeId) => {
      get().deleteEdges([edgeId]);
    },

    deleteEdges: (edgeIds) => {
      const state = get();
      const deletedEdges = state.edges.filter((edge) => edgeIds.includes(edge.id));

      const prevSelectedEdgeIds = useSelectionStore.getState().selectedEdgeIds;
      const nextSelectedEdgeIds = prevSelectedEdgeIds.filter((id) => !edgeIds.includes(id));
      useSelectionStore.getState()._setSelectedEdgeIds(nextSelectedEdgeIds);

      set(
        (state) => ({
          edges: state.edges.filter((edge) => !edgeIds.includes(edge.id)),
          selectedEdgeIds: nextSelectedEdgeIds,
          isDirty: true,
        }),
        false,
        'deleteEdges',
      );

      // #763: recordHistoryEntry 헬퍼 사용
      recordHistoryEntry({
        type: edgeIds.length > 1 ? 'batch' : 'edge:delete',
        description: edgeIds.length > 1 ? `Deleted ${edgeIds.length} connections` : 'Deleted connection',
        data: { before: deletedEdges, after: null, affectedIds: edgeIds },
      });
    },

    onEdgesChange: (changes) => {
      const hasSelectionChange = changes.some((c) => c.type === 'select');

      set(
        (state) => {
          const newEdges = applyEdgeChanges(changes, state.edges) as CanvasEdge[];
          if (!hasSelectionChange) {
            return { edges: newEdges, isDirty: true };
          }
          const selectedIds = newEdges.filter((e) => e.selected).map((e) => e.id);
          return { edges: newEdges, isDirty: true, selectedEdgeIds: selectedIds };
        },
        false,
        'onEdgesChange',
      );

      if (hasSelectionChange) {
        const selectedIds = get().edges.filter((e) => e.selected).map((e) => e.id);
        useSelectionStore.getState()._setSelectedEdgeIds(selectedIds);
      }
    },

    // --- Selection ops ---
    selectNodes: (nodeIds, append = false) => {
      const prevSelectedNodeIds = useSelectionStore.getState().selectedNodeIds;
      const nextIds = append ? [...new Set([...prevSelectedNodeIds, ...nodeIds])] : nodeIds;
      useSelectionStore.getState()._setSelectedNodeIds(nextIds);
      set(
        (state) => ({
          selectedNodeIds: nextIds,
          nodes: state.nodes.map((node) => ({ ...node, selected: nextIds.includes(node.id) })),
        }),
        false,
        'selectNodes',
      );
    },

    selectEdges: (edgeIds, append = false) => {
      const prevSelectedEdgeIds = useSelectionStore.getState().selectedEdgeIds;
      const nextIds = append ? [...new Set([...prevSelectedEdgeIds, ...edgeIds])] : edgeIds;
      useSelectionStore.getState()._setSelectedEdgeIds(nextIds);
      set(
        (state) => ({
          selectedEdgeIds: nextIds,
          edges: state.edges.map((edge) => ({ ...edge, selected: nextIds.includes(edge.id) })),
        }),
        false,
        'selectEdges',
      );
    },

    clearSelection: () => {
      useSelectionStore.getState()._clearAll();
      set(
        (state) => ({
          selectedNodeIds: [],
          selectedEdgeIds: [],
          nodes: state.nodes.map((node) => ({ ...node, selected: false })),
          edges: state.edges.map((edge) => ({ ...edge, selected: false })),
        }),
        false,
        'clearSelection',
      );
    },

    selectAll: () => {
      const state = get();
      const allNodeIds = state.nodes.map((n) => n.id);
      const allEdgeIds = state.edges.map((e) => e.id);
      useSelectionStore.getState()._setSelectedNodeIds(allNodeIds);
      useSelectionStore.getState()._setSelectedEdgeIds(allEdgeIds);
      set(
        (state) => ({
          selectedNodeIds: allNodeIds,
          selectedEdgeIds: allEdgeIds,
          nodes: state.nodes.map((node) => ({ ...node, selected: true })),
          edges: state.edges.map((edge) => ({ ...edge, selected: true })),
        }),
        false,
        'selectAll',
      );
    },

    // --- Viewport & Settings ---
    setViewport: (viewport) =>
      set((state) => ({ viewport: { ...state.viewport, ...viewport } }), false, 'setViewport'),

    updateSettings: (settings) =>
      set((state) => ({ settings: { ...state.settings, ...settings }, isDirty: true }), false, 'updateSettings'),

    // --- Status ---
    setLoading: (isLoading) =>
      set({ isLoading }, false, 'setLoading'),

    setSaving: (isSaving) =>
      set({ isSaving }, false, 'setSaving'),

    setLastSavedAt: (timestamp) =>
      set({ lastSavedAt: timestamp, isDirty: false }, false, 'setLastSavedAt'),

    setDirty: (isDirty) =>
      set({ isDirty }, false, 'setDirty'),
  };
}
