/**
 * 동기화 슬라이스 — 실시간 협업 (remote operation, conflict handling)
 */

import type { CanvasNode, CanvasEdge, CanvasSettings } from '@/types';
import { narrowOperation } from '@/types/collaboration';
import { generateId } from '@/lib/utils';
import { smartTransformNode, smartTransformEdge } from '@/lib/api/transformers';
import { loggers } from '@/lib/logger';
import { useCollaborationStore } from '../collaborationStore';

import type { SyncActions, SliceSet, SliceGet } from './types';

const log = loggers.canvas;

export function createSyncSlice(set: SliceSet, _get: SliceGet): SyncActions {
  return {
    applyRemoteOperation: (operation) => {
      // D narrowing — switch(op.type)에서 op.data가 자동 narrow됨
      const op = narrowOperation(operation);
      const { target } = op;

      switch (op.type) {
        case 'node:create': {
          const transformedNode = smartTransformNode(op.data);
          set(
            (state) => ({ nodes: [...state.nodes, transformedNode] }),
            false,
            'applyRemoteOperation:node:create',
          );
          break;
        }

        case 'node:update':
          // op.data: Partial<NodePayload> — Partial<CanvasNode>와 wire 호환
          set(
            (state) => ({
              nodes: state.nodes.map((node) =>
                node.id === target ? { ...node, ...(op.data as Partial<CanvasNode>) } : node,
              ),
            }),
            false,
            'applyRemoteOperation:node:update',
          );
          break;

        case 'node:delete':
          // op.data: null — 사용 안 함, target만 사용
          set(
            (state) => ({
              nodes: state.nodes.filter((node) => node.id !== target),
              edges: state.edges.filter(
                (edge) => edge.source !== target && edge.target !== target,
              ),
            }),
            false,
            'applyRemoteOperation:node:delete',
          );
          break;

        case 'node:move':
          // op.data: PositionPayload {x, y} — 캐스트 불필요
          set(
            (state) => ({
              nodes: state.nodes.map((node) =>
                node.id === target ? { ...node, position: op.data } : node,
              ),
            }),
            false,
            'applyRemoteOperation:node:move',
          );
          break;

        case 'edge:create': {
          const transformedEdge = smartTransformEdge(op.data);
          // FE-CANVAS-CRASH-001: skip edge if either endpoint node is absent
          set(
            (state) => {
              if (
                !state.nodes.some((n) => n.id === transformedEdge.source) ||
                !state.nodes.some((n) => n.id === transformedEdge.target)
              ) {
                return {};
              }
              return { edges: [...state.edges, transformedEdge] };
            },
            false,
            'applyRemoteOperation:edge:create',
          );
          break;
        }

        case 'edge:update':
          // op.data: Partial<EdgePayload>
          set(
            (state) => ({
              edges: state.edges.map((edge) =>
                edge.id === target ? { ...edge, ...(op.data as Partial<CanvasEdge>) } : edge,
              ),
            }),
            false,
            'applyRemoteOperation:edge:update',
          );
          break;

        case 'edge:delete':
          set(
            (state) => ({ edges: state.edges.filter((edge) => edge.id !== target) }),
            false,
            'applyRemoteOperation:edge:delete',
          );
          break;

        case 'canvas:update':
          // op.data: CanvasUpdatePayload — name/description/viewport/settings 등 optional
          if (op.data && op.data.settings) {
            set(
              (state) => ({
                settings: { ...state.settings, ...(op.data.settings as Partial<CanvasSettings>) },
              }),
              false,
              'applyRemoteOperation:canvas:update',
            );
          }
          break;

        default:
          // 모든 OperationType이 위에서 처리됨 — default는 wire에 새 type이
          // 추가됐을 때만 도달. TS는 op를 never로 좁히므로 안전한 캐스트로 로그만.
          log.warn('Unknown operation type:', (op as { type: string }).type);
      }
    },

    createLocalOperation: (type, target, data) => {
      const serverVersion = useCollaborationStore.getState().serverVersion;
      return {
        id: generateId(),
        type,
        target,
        data,
        userId: '',
        timestamp: Date.now(),
        version: serverVersion,
        versionNonce: Math.floor(Math.random() * 1e9),
      };
    },

    handleConflict: (conflict) => {
      log.warn('Conflict detected:', conflict);
    },
  };
}
