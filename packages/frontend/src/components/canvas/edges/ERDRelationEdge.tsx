import { memo } from 'react';
import {
  BaseEdge,
  EdgeLabelRenderer,
  type EdgeProps,
} from '@xyflow/react';
import { useERDRelationEdge } from './useERDRelationEdge';

// ─────────────────────────────────────────────────────────────────────────────
// ERDRelationEdge — crow's foot 카디널리티 마커를 가진 ERD 관계 엣지
// ─────────────────────────────────────────────────────────────────────────────
function ERDMarkerDefs({ edgeId, color }: { edgeId: string; color: string }) {
  return (
    <defs>
      {/* one: || — 수직선 2개 */}
      <marker
        id={`${edgeId}-erd-one`}
        viewBox="0 0 12 12"
        refX="12"
        refY="6"
        markerWidth="12"
        markerHeight="12"
        orient="auto"
      >
        <line x1="8" y1="2" x2="8" y2="10" stroke={color} strokeWidth="1.5" />
        <line x1="12" y1="2" x2="12" y2="10" stroke={color} strokeWidth="1.5" />
      </marker>

      {/* many: >| — crow's foot (갈라진 선 + 수직선) */}
      <marker
        id={`${edgeId}-erd-many`}
        viewBox="0 0 12 12"
        refX="12"
        refY="6"
        markerWidth="12"
        markerHeight="12"
        orient="auto"
      >
        <line x1="12" y1="2" x2="12" y2="10" stroke={color} strokeWidth="1.5" />
        <polyline points="0,6 12,2" fill="none" stroke={color} strokeWidth="1.5" />
        <polyline points="0,6 12,10" fill="none" stroke={color} strokeWidth="1.5" />
      </marker>

      {/* zero-one: O| — 원 + 수직선 */}
      <marker
        id={`${edgeId}-erd-zero-one`}
        viewBox="0 0 16 12"
        refX="16"
        refY="6"
        markerWidth="16"
        markerHeight="12"
        orient="auto"
      >
        <circle cx="5" cy="6" r="3" fill="none" stroke={color} strokeWidth="1.5" />
        <line x1="12" y1="2" x2="12" y2="10" stroke={color} strokeWidth="1.5" />
      </marker>

      {/* zero-many: O>| — 원 + crow's foot */}
      <marker
        id={`${edgeId}-erd-zero-many`}
        viewBox="0 0 20 12"
        refX="20"
        refY="6"
        markerWidth="20"
        markerHeight="12"
        orient="auto"
      >
        <circle cx="5" cy="6" r="3" fill="none" stroke={color} strokeWidth="1.5" />
        <line x1="16" y1="2" x2="16" y2="10" stroke={color} strokeWidth="1.5" />
        <polyline points="8,6 16,2" fill="none" stroke={color} strokeWidth="1.5" />
        <polyline points="8,6 16,10" fill="none" stroke={color} strokeWidth="1.5" />
      </marker>

      {/* source-end 마커용 (orient="auto-start-reverse" 대신 명시적 반전 마커 사용) */}

      {/* one-start: 반전된 || */}
      <marker
        id={`${edgeId}-erd-one-start`}
        viewBox="0 0 12 12"
        refX="0"
        refY="6"
        markerWidth="12"
        markerHeight="12"
        orient="auto"
      >
        <line x1="0" y1="2" x2="0" y2="10" stroke={color} strokeWidth="1.5" />
        <line x1="4" y1="2" x2="4" y2="10" stroke={color} strokeWidth="1.5" />
      </marker>

      {/* many-start: 반전된 >| */}
      <marker
        id={`${edgeId}-erd-many-start`}
        viewBox="0 0 12 12"
        refX="0"
        refY="6"
        markerWidth="12"
        markerHeight="12"
        orient="auto"
      >
        <line x1="0" y1="2" x2="0" y2="10" stroke={color} strokeWidth="1.5" />
        <polyline points="12,6 0,2" fill="none" stroke={color} strokeWidth="1.5" />
        <polyline points="12,6 0,10" fill="none" stroke={color} strokeWidth="1.5" />
      </marker>

      {/* zero-one-start: 반전된 O| */}
      <marker
        id={`${edgeId}-erd-zero-one-start`}
        viewBox="0 0 16 12"
        refX="0"
        refY="6"
        markerWidth="16"
        markerHeight="12"
        orient="auto"
      >
        <line x1="4" y1="2" x2="4" y2="10" stroke={color} strokeWidth="1.5" />
        <circle cx="11" cy="6" r="3" fill="none" stroke={color} strokeWidth="1.5" />
      </marker>

      {/* zero-many-start: 반전된 O>| */}
      <marker
        id={`${edgeId}-erd-zero-many-start`}
        viewBox="0 0 20 12"
        refX="0"
        refY="6"
        markerWidth="20"
        markerHeight="12"
        orient="auto"
      >
        <line x1="4" y1="2" x2="4" y2="10" stroke={color} strokeWidth="1.5" />
        <polyline points="12,6 4,2" fill="none" stroke={color} strokeWidth="1.5" />
        <polyline points="12,6 4,10" fill="none" stroke={color} strokeWidth="1.5" />
        <circle cx="15" cy="6" r="3" fill="none" stroke={color} strokeWidth="1.5" />
      </marker>
    </defs>
  );
}

export function ERDRelationEdge({
  id,
  sourceX,
  sourceY,
  targetX,
  targetY,
  sourcePosition: _sp,
  targetPosition: _tp,
  data,
  style,
  selected,
}: EdgeProps) {
  void _sp; void _tp; // #34: getStraightPath doesn't need positions

  const {
    edgePath,
    labelX,
    labelY,
    color,
    strokeWidth,
    markerStart,
    markerEnd,
    edgeData,
  } = useERDRelationEdge({ id, sourceX, sourceY, targetX, targetY, data, selected });

  return (
    <>
      <ERDMarkerDefs edgeId={id} color={color} />

      <BaseEdge
        id={id}
        path={edgePath}
        markerStart={markerStart}
        markerEnd={markerEnd}
        style={{
          ...style,
          stroke: color,
          strokeWidth,
          transition: 'stroke-width 0.2s ease',
        }}
        interactionWidth={20}
      />

      {edgeData?.label && (
        <EdgeLabelRenderer>
          <div
            style={{
              position: 'absolute',
              transform: `translate(-50%, -50%) translate(${labelX}px,${labelY}px)`,
              pointerEvents: 'all',
            }}
            className="nodrag nopan"
          >
            <span
              className="rounded bg-[var(--color-surface)] px-2 py-0.5 text-xs font-medium shadow-sm"
              style={{ color }}
            >
              {edgeData.label}
            </span>
          </div>
        </EdgeLabelRenderer>
      )}
    </>
  );
}

export default memo(ERDRelationEdge);
