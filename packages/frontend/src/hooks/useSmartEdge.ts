/**
 * useSmartEdge — SmartEdge ViewModel 훅 (#1262)
 *
 * MVVM Phase 1: 노드 조회 + 스마트 핸들 계산 로직을 View에서 분리.
 * View는 resolvedProps를 DefaultEdge에 전달하기만 한다.
 */

import { useMemo } from 'react';
import { useNodes, type EdgeProps, type Node } from '@xyflow/react';
import type { CanvasEdge } from '@/types';
import { useSmartEdgeUtils } from './useSmartEdgeUtils';
import type { HandleSide } from '@/components/canvas/edges/smartEdgeUtils';

interface UseSmartEdgeReturn {
  resolvedProps: EdgeProps<CanvasEdge>;
}

function isHandleSide(value: unknown): value is HandleSide {
  return value === 'top' || value === 'right' || value === 'bottom' || value === 'left';
}

function isDecisionTreeEdge(data: EdgeProps<CanvasEdge>['data']): boolean {
  return data?.relation === 'parent-child' || data?.diagramMode === 'decision-tree';
}

export function useSmartEdge(props: EdgeProps<CanvasEdge>): UseSmartEdgeReturn {
  const nodes = useNodes();
  const { getDecisionTreeHandleSides, getSmartHandleSides, getHandleXY, SIDE_TO_POSITION } = useSmartEdgeUtils();

  // 캔버스 노드 수에 비례하던 O(n) find() 두 번 → nodes 참조가 그대로면 캐시 hit.
  const sourceNode = useMemo<Node | undefined>(
    () => nodes.find((n) => n.id === props.source),
    [nodes, props.source],
  );
  const targetNode = useMemo<Node | undefined>(
    () => nodes.find((n) => n.id === props.target),
    [nodes, props.target],
  );

  // Fall back to whatever coordinates React Flow already computed when a node
  // cannot be found in the store (e.g., during edge creation drag).
  if (!sourceNode || !targetNode) {
    return { resolvedProps: props };
  }

  const smartSides = isDecisionTreeEdge(props.data)
    ? getDecisionTreeHandleSides(sourceNode, targetNode)
    : getSmartHandleSides(sourceNode, targetNode);
  const sourceSide = isHandleSide(props.data?.fromSide)
    ? (isDecisionTreeEdge(props.data) && props.data.fromSide === 'top' ? smartSides.sourceSide : props.data.fromSide)
    : smartSides.sourceSide;
  const targetSide = isHandleSide(props.data?.toSide) ? props.data.toSide : smartSides.targetSide;
  const src = getHandleXY(sourceNode, sourceSide);
  const tgt = getHandleXY(targetNode, targetSide);

  return {
    resolvedProps: {
      ...props,
      sourceX: src.x,
      sourceY: src.y,
      targetX: tgt.x,
      targetY: tgt.y,
      sourcePosition: SIDE_TO_POSITION[sourceSide],
      targetPosition: SIDE_TO_POSITION[targetSide],
    },
  };
}
