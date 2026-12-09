/**
 * FlowchartStepEdge — step (직각) 엣지 + 화살표 마커 (#34)
 *
 * - smoothstep 경로 (borderRadius: 8 — 살짝 둥근 직각)
 * - 화살표 마커 (end)
 * - 라벨 지원 (Yes/No 결정 분기)
 * - 선택 시 primary 하이라이트
 *
 * #1250: 비즈니스 로직은 useFlowchartStepEdge ViewModel 훅으로 추출.
 * 본 컴포넌트는 vm 결과만 소비하는 View.
 */

import { memo } from 'react';
import { BaseEdge, EdgeLabelRenderer, type EdgeProps } from '@xyflow/react';

import { cn } from '@/lib/utils';
import { useFlowchartStepEdge } from '@/hooks/mvvm/useFlowchartStepEdge';

function FlowchartStepEdge({
  id,
  sourceX,
  sourceY,
  targetX,
  targetY,
  sourcePosition,
  targetPosition,
  selected,
  data,
  style,
}: EdgeProps) {
  const vm = useFlowchartStepEdge({
    sourceX,
    sourceY,
    targetX,
    targetY,
    sourcePosition,
    targetPosition,
    selected,
    data,
  });

  return (
    <>
      <defs>
        <marker
          id={`${id}-fc-arrow`}
          markerWidth="10"
          markerHeight="7"
          refX="9"
          refY="3.5"
          orient="auto"
        >
          <polygon points="0 0, 10 3.5, 0 7" fill={vm.strokeColor} />
        </marker>
      </defs>

      <BaseEdge
        id={id}
        path={vm.edgePath}
        markerEnd={`url(#${id}-fc-arrow)`}
        style={{
          ...style,
          stroke: vm.strokeColor,
          strokeWidth: vm.strokeWidth,
          transition: 'stroke 0.2s ease, stroke-width 0.2s ease',
        }}
        className={cn(selected && '!stroke-primary-500')}
        interactionWidth={16}
      />

      {vm.label && (
        <EdgeLabelRenderer>
          <div
            style={{
              position: 'absolute',
              transform: `translate(-50%, -50%) translate(${vm.labelX}px,${vm.labelY}px)`,
              pointerEvents: 'all',
            }}
            className="nodrag nopan"
          >
            <span
              className={cn(
                'rounded-md border px-2 py-0.5 text-xs font-semibold shadow-sm',
                vm.labelColor,
              )}
            >
              {vm.label}
            </span>
          </div>
        </EdgeLabelRenderer>
      )}
    </>
  );
}

export default memo(FlowchartStepEdge);
