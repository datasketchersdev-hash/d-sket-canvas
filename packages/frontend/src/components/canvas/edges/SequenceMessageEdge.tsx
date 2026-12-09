import { memo } from 'react';
import {
  BaseEdge,
  EdgeLabelRenderer,
  type EdgeProps,
} from '@xyflow/react';

import {
  useSequenceMessageEdge,
  type SequenceMessageEdgeData,
} from '@/hooks/useSequenceMessageEdge';

// ─────────────────────────────────────────────────────────────────────────────
// SequenceMessageEdge — 시퀀스 다이어그램 수평 메시지 화살표 엣지
// ─────────────────────────────────────────────────────────────────────────────

/**
 * 화살표 마커 SVG 정의
 * - filled: 동기 호출 (채워진 삼각형)
 * - open: 비동기 응답 (빈 삼각형, fill:none)
 */
function SequenceArrowDefs({
  edgeId,
  color,
  isAsync,
}: {
  edgeId: string;
  color: string;
  isAsync: boolean;
}) {
  return (
    <defs>
      {isAsync ? (
        /* open 화살표 — 비동기/응답 */
        <marker
          id={`${edgeId}-seq-arrow`}
          viewBox="0 0 12 12"
          refX="12"
          refY="6"
          markerWidth="10"
          markerHeight="10"
          orient="auto"
        >
          <polyline
            points="0,1 12,6 0,11"
            fill="none"
            stroke={color}
            strokeWidth="2"
            strokeLinejoin="round"
          />
        </marker>
      ) : (
        /* filled 화살표 — 동기 호출 */
        <marker
          id={`${edgeId}-seq-arrow`}
          viewBox="0 0 12 12"
          refX="12"
          refY="6"
          markerWidth="10"
          markerHeight="10"
          orient="auto"
        >
          <polygon
            points="0,0 12,6 0,12"
            fill={color}
            stroke={color}
            strokeWidth="1"
            strokeLinejoin="round"
          />
        </marker>
      )}
    </defs>
  );
}

export function SequenceMessageEdge({
  id,
  sourceX,
  sourceY,
  targetX,
  targetY,
  data,
  style,
  selected,
}: EdgeProps) {
  const vm = useSequenceMessageEdge({
    data: data as SequenceMessageEdgeData | undefined,
    sourceX,
    sourceY,
    targetX,
    targetY,
    selected: !!selected,
  });

  return (
    <>
      <SequenceArrowDefs edgeId={id} color={vm.color} isAsync={vm.isAsync} />

      <BaseEdge
        id={id}
        path={vm.edgePath}
        markerEnd={`url(#${id}-seq-arrow)`}
        style={{
          ...style,
          stroke: vm.color,
          strokeWidth: vm.strokeWidth,
          strokeDasharray: vm.strokeDasharray,
          transition: 'stroke-width 0.2s ease',
        }}
        interactionWidth={20}
      />

      {vm.label && (
        <EdgeLabelRenderer>
          <div
            style={{
              position: 'absolute',
              // 라벨을 엣지 위 중앙에 배치 (Y축 offset -16px)
              transform: `translate(-50%, -100%) translate(${vm.labelX}px,${vm.labelY - 4}px)`,
              pointerEvents: 'all',
            }}
            className="nodrag nopan"
          >
            <span
              className="rounded bg-[var(--color-surface)] px-2 py-0.5 text-xs font-medium shadow-sm"
              style={{ color: vm.color }}
            >
              {vm.label}
            </span>
          </div>
        </EdgeLabelRenderer>
      )}
    </>
  );
}

export default memo(SequenceMessageEdge);
