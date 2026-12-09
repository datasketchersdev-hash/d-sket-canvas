/**
 * OrgChartEdge — 수직 step 직선 엣지 (#34)
 *
 * - smoothstep + borderRadius: 0 (완전 직각)
 * - 화살표 없음 (계층 구조 표현)
 * - 선택 시 indigo 하이라이트
 */

import { memo } from 'react';
import {
  BaseEdge,
  type EdgeProps,
} from '@xyflow/react';
import { cn } from '@/lib/utils';
import { useOrgChartEdge } from '@/hooks/useOrgChartEdge';

function OrgChartEdge({
  id,
  sourceX,
  sourceY,
  targetX,
  targetY,
  sourcePosition,
  targetPosition,
  selected,
  style,
}: EdgeProps) {
  const { edgePath, edgeStyle } = useOrgChartEdge({
    sourceX,
    sourceY,
    sourcePosition,
    targetX,
    targetY,
    targetPosition,
    selected,
    style,
  });

  return (
    <BaseEdge
      id={id}
      path={edgePath}
      style={edgeStyle}
      className={cn(selected && '!stroke-indigo-500')}
      interactionWidth={16}
    />
  );
}

export default memo(OrgChartEdge);
