/**
 * applyRemoteOperation — 원격 오퍼레이션을 캔버스 스토어에 적용
 * 백엔드 DTO → React Flow 형식 변환 포함
 */

import { useCanvasStore, setSkipHistory } from '@/store/canvasStore';
import {
  smartTransformNode,
  smartTransformEdge,
  needsEdgeTransformation,
} from '@/lib/api/transformers';
import { loggers } from '@/lib/logger';
import type { CanvasNode, CanvasEdge, Operation } from '@/types';
import { narrowOperation } from '@/types/collaboration';

const log = loggers.canvas;

interface ApplyDeps {
  addNode: ReturnType<typeof useCanvasStore.getState>['addNode'];
  updateNode: ReturnType<typeof useCanvasStore.getState>['updateNode'];
  deleteNode: ReturnType<typeof useCanvasStore.getState>['deleteNode'];
  addEdge: ReturnType<typeof useCanvasStore.getState>['addEdge'];
  updateEdge: ReturnType<typeof useCanvasStore.getState>['updateEdge'];
  deleteEdge: ReturnType<typeof useCanvasStore.getState>['deleteEdge'];
}

export function createApplyRemoteOperation(deps: ApplyDeps) {
  const { addNode, updateNode, deleteNode, addEdge, updateEdge, deleteEdge } = deps;

  return (operation: Operation) => {
    setSkipHistory(true);
    try {
      // type 디스크리미네이터로 좁히면 각 case의 data가 자동으로 narrow됨
      const op = narrowOperation(operation);
      const { type, target } = op;

      switch (op.type) {
        case 'node:create': {
          // op.data: NodePayload (id/x/y/...)
          const transformedNode = smartTransformNode(op.data);
          addNode(transformedNode);
          break;
        }
        case 'node:update':
          // op.data: Partial<NodePayload> — Partial<CanvasNode>와 wire 호환
          updateNode(target, op.data as Partial<CanvasNode>);
          break;
        case 'node:delete':
          // op.data: null
          deleteNode(target);
          break;
        case 'node:move':
          // op.data: { x: number; y: number } — 캐스트 불필요
          updateNode(target, { position: op.data });
          break;
        case 'edge:create': {
          const transformedEdge = smartTransformEdge(op.data);
          // FE-CANVAS-CRASH-001: guard against orphaned edges
          const { nodes: currentNodes } = useCanvasStore.getState();
          if (
            !currentNodes.some((n) => n.id === transformedEdge.source) ||
            !currentNodes.some((n) => n.id === transformedEdge.target)
          ) {
            log.warn('[FE-CANVAS-CRASH-001] Skipping edge:create — endpoint node missing', {
              source: transformedEdge.source,
              target: transformedEdge.target,
            });
            break;
          }
          addEdge(transformedEdge);
          break;
        }
        case 'edge:update': {
          if (needsEdgeTransformation(op.data)) {
            updateEdge(target, smartTransformEdge(op.data));
          } else {
            updateEdge(target, op.data as CanvasEdge);
          }
          break;
        }
        case 'edge:delete':
          deleteEdge(target);
          break;
        default:
          log.warn('Unknown operation type:', type);
      }
    } catch (err) {
      log.error('Failed to apply remote operation:', err, operation);
    } finally {
      setSkipHistory(false);
    }
  };
}
