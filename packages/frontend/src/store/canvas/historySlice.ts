/**
 * 히스토리 슬라이스 — undo/redo, pushHistory, applyHistoryEntry
 */

import type { CanvasNode, CanvasEdge } from '@/types';
import { loggers } from '@/lib/logger';
import { useHistoryStore } from '../historyStore';

import type { HistoryActions, SliceSet, SliceGet } from './types';
import { removeCanvasElements, restoreCanvasElements, type CanvasElements } from './elementChanges';

const log = loggers.canvas;

export function createHistorySlice(set: SliceSet, get: SliceGet): HistoryActions {
  return {
    clearHistory: () => {
      useHistoryStore.getState().clearHistory();
      set({ canUndo: false, canRedo: false }, false, 'clearHistory');
    },

    undo: () => {
      const historyStore = useHistoryStore.getState();
      if (!historyStore.canUndo()) return;

      const entry = historyStore.undo();
      if (entry) {
        get().applyHistoryEntry(entry, 'undo');
        set(
          { canUndo: historyStore.canUndo(), canRedo: historyStore.canRedo(), isDirty: true },
          false,
          'undo',
        );
      }
    },

    redo: () => {
      const historyStore = useHistoryStore.getState();
      if (!historyStore.canRedo()) return;

      const entry = historyStore.redo();
      if (entry) {
        get().applyHistoryEntry(entry, 'redo');
        set(
          { canUndo: historyStore.canUndo(), canRedo: historyStore.canRedo(), isDirty: true },
          false,
          'redo',
        );
      }
    },

    applyHistoryEntry: (entry, direction) => {
      const { type, data } = entry;
      const isUndo = direction === 'undo';

      switch (type) {
        case 'node:create': {
          if (isUndo) {
            const nodeId = (data.after as CanvasNode)?.id;
            if (nodeId) {
              set(
                (state) => ({
                  nodes: state.nodes.filter((n) => n.id !== nodeId),
                  edges: state.edges.filter((e) => e.source !== nodeId && e.target !== nodeId),
                  isDirty: true,
                }),
                false,
                'applyHistoryEntry:node:create:undo',
              );
            }
          } else {
            const node = data.after as CanvasNode;
            if (node) {
              set(
                (state) => ({ nodes: [...state.nodes, node], isDirty: true }),
                false,
                'applyHistoryEntry:node:create:redo',
              );
            }
          }
          break;
        }

        case 'node:update': {
          const targetNode = isUndo ? data.before : data.after;
          if (targetNode && typeof targetNode === 'object' && 'id' in targetNode) {
            set(
              (state) => ({
                nodes: state.nodes.map((n) =>
                  n.id === (targetNode as CanvasNode).id ? (targetNode as CanvasNode) : n,
                ),
                isDirty: true,
              }),
              false,
              `applyHistoryEntry:node:update:${direction}`,
            );
          }
          break;
        }

        case 'node:delete': {
          if (isUndo) {
            const beforeData = data.before as { nodes?: CanvasNode[]; edges?: CanvasEdge[] } | CanvasNode | null;
            if (beforeData) {
              let nodesToRestore: CanvasNode[] = [];
              let edgesToRestore: CanvasEdge[] = [];

              if ('nodes' in beforeData && beforeData.nodes) {
                nodesToRestore = beforeData.nodes;
                edgesToRestore = beforeData.edges || [];
              } else if ('id' in beforeData) {
                nodesToRestore = [beforeData as CanvasNode];
              }

              set(
                (state) => ({
                  nodes: [...state.nodes, ...nodesToRestore],
                  edges: [...state.edges, ...edgesToRestore],
                  isDirty: true,
                }),
                false,
                'applyHistoryEntry:node:delete:undo',
              );
            }
          } else {
            const affectedIds = data.affectedIds || [];
            set(
              (state) => ({
                nodes: state.nodes.filter((n) => !affectedIds.includes(n.id)),
                edges: state.edges.filter(
                  (e) => !affectedIds.includes(e.source) && !affectedIds.includes(e.target),
                ),
                isDirty: true,
              }),
              false,
              'applyHistoryEntry:node:delete:redo',
            );
          }
          break;
        }

        case 'node:move': {
          const targetPos = isUndo ? data.before : data.after;
          if (targetPos && typeof targetPos === 'object' && 'id' in targetPos) {
            const { id, position } = targetPos as { id: string; position: { x: number; y: number } };
            if (position) {
              set(
                (state) => ({
                  nodes: state.nodes.map((n) => (n.id === id ? { ...n, position } : n)),
                  isDirty: true,
                }),
                false,
                `applyHistoryEntry:node:move:${direction}`,
              );
            }
          }
          break;
        }

        case 'edge:create': {
          if (isUndo) {
            const edgeId = (data.after as CanvasEdge)?.id;
            if (edgeId) {
              set(
                (state) => ({ edges: state.edges.filter((e) => e.id !== edgeId), isDirty: true }),
                false,
                'applyHistoryEntry:edge:create:undo',
              );
            }
          } else {
            const edge = data.after as CanvasEdge;
            if (edge) {
              set(
                (state) => ({ edges: [...state.edges, edge], isDirty: true }),
                false,
                'applyHistoryEntry:edge:create:redo',
              );
            }
          }
          break;
        }

        case 'edge:update': {
          const targetEdge = isUndo ? data.before : data.after;
          if (targetEdge && typeof targetEdge === 'object' && 'id' in targetEdge) {
            set(
              (state) => ({
                edges: state.edges.map((e) =>
                  e.id === (targetEdge as CanvasEdge).id ? (targetEdge as CanvasEdge) : e,
                ),
                isDirty: true,
              }),
              false,
              `applyHistoryEntry:edge:update:${direction}`,
            );
          }
          break;
        }

        case 'edge:delete': {
          if (isUndo) {
            const edgesToRestore = Array.isArray(data.before) ? data.before : [data.before];
            set(
              (state) => ({
                edges: [...state.edges, ...(edgesToRestore as CanvasEdge[]).filter(Boolean)],
                isDirty: true,
              }),
              false,
              'applyHistoryEntry:edge:delete:undo',
            );
          } else {
            const affectedIds = data.affectedIds || [];
            set(
              (state) => ({
                edges: state.edges.filter((e) => !affectedIds.includes(e.id)),
                isDirty: true,
              }),
              false,
              'applyHistoryEntry:edge:delete:redo',
            );
          }
          break;
        }

        case 'batch': {
          if (data.graphChange) {
            const isDeletion = data.graphChange === 'delete';
            const elements = (isDeletion ? data.before : data.after) as CanvasElements;
            const apply = isUndo === isDeletion ? restoreCanvasElements : removeCanvasElements;
            apply(get(), set, elements);
            break;
          }

          const beforeData = data.before as { nodes?: CanvasNode[]; edges?: CanvasEdge[] } | null;

          if (isUndo && beforeData) {
            const nodesToRestore = beforeData.nodes || [];
            const edgesToRestore = beforeData.edges || [];
            set(
              (state) => ({
                nodes: [...state.nodes, ...nodesToRestore],
                edges: [...state.edges, ...edgesToRestore],
                isDirty: true,
              }),
              false,
              'applyHistoryEntry:batch:undo',
            );
          } else if (isUndo && !beforeData) {
            const affectedIds = data.affectedIds || [];
            set(
              (state) => ({
                nodes: state.nodes.filter((n) => !affectedIds.includes(n.id)),
                edges: state.edges.filter(
                  (e) => !affectedIds.includes(e.source) && !affectedIds.includes(e.target),
                ),
                isDirty: true,
              }),
              false,
              'applyHistoryEntry:batch:undo:creation',
            );
          } else if (!isUndo) {
            const affectedIds = data.affectedIds || [];
            set(
              (state) => ({
                nodes: state.nodes.filter((n) => !affectedIds.includes(n.id)),
                edges: state.edges.filter(
                  (e) => !affectedIds.includes(e.source) && !affectedIds.includes(e.target),
                ),
                isDirty: true,
              }),
              false,
              'applyHistoryEntry:batch:redo',
            );
          }
          break;
        }

        default:
          log.warn('Unknown history entry type:', type);
      }
    },
  };
}
