/**
 * useOrgChartEdge — OrgChartEdge ViewModel 훅 (#1253)
 *
 * MVVM Phase 1: OrgChartEdge 비즈 로직(경로 계산, 스타일 파생)을 View에서 분리.
 */

import { getSmoothStepPath, type Position } from '@xyflow/react';
import type { CSSProperties } from 'react';

interface UseOrgChartEdgeParams {
  sourceX: number;
  sourceY: number;
  sourcePosition: Position;
  targetX: number;
  targetY: number;
  targetPosition: Position;
  selected?: boolean;
  style?: CSSProperties;
}

interface UseOrgChartEdgeReturn {
  edgePath: string;
  edgeStyle: CSSProperties;
}

export function useOrgChartEdge({
  sourceX,
  sourceY,
  sourcePosition,
  targetX,
  targetY,
  targetPosition,
  selected,
  style,
}: UseOrgChartEdgeParams): UseOrgChartEdgeReturn {
  const [edgePath] = getSmoothStepPath({
    sourceX,
    sourceY,
    sourcePosition,
    targetX,
    targetY,
    targetPosition,
    borderRadius: 0,
  });

  const edgeStyle: CSSProperties = {
    ...style,
    stroke: selected ? 'var(--color-indigo-500, #6366f1)' : 'var(--color-border-strong)',
    strokeWidth: selected ? 2.5 : 2,
    transition: 'stroke 0.2s ease',
  };

  return { edgePath, edgeStyle };
}
