import { memo, useCallback, useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import {
  BaseEdge,
  EdgeLabelRenderer,
  type EdgeProps,
  useReactFlow,
} from '@xyflow/react';
import { Tag, Trash2, Minus, MoveRight, ArrowLeftRight, AlignJustify, Dot } from 'lucide-react';

import type { CanvasEdge, EdgeDirection, EdgeLineStyle, EdgeLineWidth } from '@/types';
import { cn } from '@/lib/utils';
import { useCanvasActions } from '@/hooks/mvvm/useCanvasVM';
import { useDefaultEdge, type EdgeShapeType } from '@/hooks/mvvm/useDefaultEdge';

// ─────────────────────────────────────────────────────────────────────────────
// EdgeStylePanel — FE-001
// ─────────────────────────────────────────────────────────────────────────────

interface EdgeStylePanelProps {
  edgeId: string;
  lineStyle: EdgeLineStyle;
  lineWidth: EdgeLineWidth;
  direction: EdgeDirection;
  edgeType: EdgeShapeType;
}

/** 엣지 경로 모양 아이콘 — 16×10 인라인 SVG */
function EdgeShapeIcon({ type }: { type: EdgeShapeType }) {
  const paths: Record<EdgeShapeType, string> = {
    bezier:     'M 0 9 C 4 9 4 1 8 1',
    straight:   'M 0 5 L 8 5',
    smoothstep: 'M 0 9 C 0 9 0 1 4 1 C 4 1 8 1 8 1',
    step:       'M 0 9 L 4 9 L 4 1 L 8 1',
  };
  return (
    <svg width="16" height="10" viewBox="0 0 8 10" fill="none" strokeWidth={1.5} stroke="currentColor" strokeLinecap="round">
      <path d={paths[type]} />
    </svg>
  );
}

function EdgeStylePanel({ edgeId, lineStyle, lineWidth, direction, edgeType }: EdgeStylePanelProps) {
  const { updateEdge } = useCanvasActions();
  const { getEdge } = useReactFlow();
  const { t } = useTranslation('canvas');

  const apply = useCallback(
    (patch: Partial<CanvasEdge['data']>) => {
      const edge = getEdge(edgeId);
      if (!edge) return;
      updateEdge(edgeId, { data: { ...edge.data, ...patch } });
    },
    [edgeId, getEdge, updateEdge]
  );

  const btnBase =
    'flex items-center justify-center rounded px-1.5 py-0.5 text-xs transition-colors';
  const btnActive = 'bg-[var(--color-button-primary)] text-[color:var(--color-button-primary-foreground)]';
  const btnInactive =
    'bg-[var(--color-surface-raised)] text-[var(--color-text-secondary)] hover:bg-[var(--color-border)]';

  return (
    <div
      className="mb-1 flex flex-col items-center gap-1 rounded-lg border border-[var(--color-border)] bg-[var(--color-surface)] px-2 py-1.5 shadow-lg"
      onClick={(e) => e.stopPropagation()}
    >
      {/* FE-EDGE-STYLE-001: 경로 타입 (4종) */}
      <div className="flex gap-0.5">
        {(['bezier', 'straight', 'smoothstep', 'step'] as EdgeShapeType[]).map((shapeType) => (
          <button
            key={shapeType}
            className={cn(btnBase, edgeType === shapeType ? btnActive : btnInactive)}
            title={t(`edge.${shapeType}`)}
            onClick={() => apply({ edgeType: shapeType })}
          >
            <EdgeShapeIcon type={shapeType} />
          </button>
        ))}
      </div>

      {/* 선 종류 */}
      <div className="flex gap-0.5">
        <button
          className={cn(btnBase, lineStyle === 'solid' ? btnActive : btnInactive)}
          title={t('edge.solid')}
          onClick={() => apply({ lineStyle: 'solid' })}
        >
          <Minus className="h-3 w-3" />
        </button>
        <button
          className={cn(btnBase, lineStyle === 'dotted' ? btnActive : btnInactive)}
          title={t('edge.dotted')}
          onClick={() => apply({ lineStyle: 'dotted' })}
        >
          <Dot className="h-3 w-3" />
        </button>
        <button
          className={cn(btnBase, lineStyle === 'dashed' ? btnActive : btnInactive)}
          title={t('edge.dashed')}
          onClick={() => apply({ lineStyle: 'dashed' })}
        >
          <AlignJustify className="h-3 w-3" />
        </button>
      </div>

      {/* 방향 */}
      <div className="flex gap-0.5">
        <button
          className={cn(btnBase, direction === 'none' ? btnActive : btnInactive)}
          title={t('edge.noDirection')}
          onClick={() => apply({ direction: 'none', fromEnd: 'none', toEnd: 'none' })}
        >
          <Minus className="h-3 w-3" />
        </button>
        <button
          className={cn(btnBase, direction === 'forward' ? btnActive : btnInactive)}
          title={t('edge.singleDirection')}
          onClick={() => apply({ direction: 'forward', fromEnd: 'none', toEnd: 'arrow' })}
        >
          <MoveRight className="h-3 w-3" />
        </button>
        <button
          className={cn(btnBase, direction === 'both' ? btnActive : btnInactive)}
          title={t('edge.bothDirections')}
          onClick={() => apply({ direction: 'both', fromEnd: 'arrow', toEnd: 'arrow' })}
        >
          <ArrowLeftRight className="h-3 w-3" />
        </button>
      </div>

      {/* 선 굵기 */}
      <div className="flex gap-0.5">
        <button
          className={cn(btnBase, lineWidth === 'thin' ? btnActive : btnInactive)}
          title={t('edge.thin')}
          onClick={() => apply({ lineWidth: 'thin' })}
        >
          <span className="font-mono text-[10px]">—</span>
        </button>
        <button
          className={cn(btnBase, lineWidth === 'medium' ? btnActive : btnInactive)}
          title={t('edge.medium')}
          onClick={() => apply({ lineWidth: 'medium' })}
        >
          <span className="font-mono text-[10px] font-bold">—</span>
        </button>
        <button
          className={cn(btnBase, lineWidth === 'thick' ? btnActive : btnInactive)}
          title={t('edge.thick')}
          onClick={() => apply({ lineWidth: 'thick' })}
        >
          <span className="font-mono text-xs font-black">—</span>
        </button>
      </div>
    </div>
  );
}

// ─────────────────────────────────────────────────────────────────────────────

/**
 * Default edge component with optional label
 * Supports custom colors, labels, and delete button
 */
function DefaultEdge({
  id,
  sourceX,
  sourceY,
  targetX,
  targetY,
  sourcePosition,
  targetPosition,
  style = {},
  selected,
  data,
}: EdgeProps<CanvasEdge>) {
  const { t } = useTranslation('canvas');
  const { getEdge } = useReactFlow();
  const agendaEdge = data?.diagramMode === 'meeting-agenda' && getEdge(id)?.selectable === false;
  const vm = useDefaultEdge({
    id,
    sourceX,
    sourceY,
    targetX,
    targetY,
    sourcePosition,
    targetPosition,
    data,
  });

  // memo(DefaultEdge) 무력화 방지: BaseEdge style을 안정 참조로 유지
  const edgeStyle = useMemo(
    () => ({
      ...style,
      strokeWidth: selected || vm.isHovered ? vm.baseStroke + 1 : vm.baseStroke,
      stroke: vm.strokeColor || undefined,
      strokeDasharray: vm.strokeDasharray,
      transition: 'stroke-width 0.2s ease',
    }),
    [style, selected, vm.isHovered, vm.baseStroke, vm.strokeColor, vm.strokeDasharray],
  );

  return (
    <>
      {/* Custom SVG markers for bidirectional support */}
      <defs>
        {/* Target-end arrow (orient="auto") */}
        <marker
          id={`${id}-arrow`}
          markerWidth="10"
          markerHeight="7"
          refX="9"
          refY="3.5"
          orient="auto"
        >
          <polygon
            points="0 0, 10 3.5, 0 7"
            fill={vm.strokeColor ?? 'var(--color-border-strong)'}
          />
        </marker>
        {/* Source-end arrow for bidirectional — explicit left-pointing polygon
            (avoids orient="auto-start-reverse" browser inconsistencies)         */}
        <marker
          id={`${id}-arrow-start`}
          markerWidth="10"
          markerHeight="7"
          refX="1"
          refY="3.5"
          orient="auto"
        >
          <polygon
            points="10 0, 0 3.5, 10 7"
            fill={vm.strokeColor ?? 'var(--color-border-strong)'}
          />
        </marker>
      </defs>

      {/* Edge path */}
      <BaseEdge
        id={id}
        path={vm.edgePath}
        markerEnd={vm.showMarkerEnd ? vm.arrowMarker : undefined}
        markerStart={vm.showMarkerStart ? vm.arrowMarkerStart : undefined}
        style={edgeStyle}
        className={cn(
          'transition-all duration-200',
          selected && '!stroke-primary-500',
          !vm.strokeColor && !selected && 'stroke-[var(--color-border-strong)]'
        )}
        interactionWidth={20}
      />

      {/* Invisible wider path for hover detection */}
      <path
        d={vm.edgePath}
        fill="none"
        strokeWidth={20}
        stroke="transparent"
        className="cursor-pointer"
        onMouseEnter={() => vm.setIsHovered(true)}
        onMouseLeave={() => vm.setIsHovered(false)}
      />

      {/* Edge label and controls */}
      <EdgeLabelRenderer>
        <div
          style={{
            position: 'absolute',
            transform: `translate(-50%, -50%) translate(${vm.labelX}px,${vm.labelY}px)`,
            pointerEvents: 'all',
          }}
          className="nodrag nopan"
          onMouseEnter={() => vm.setIsHovered(true)}
          onMouseLeave={() => vm.setIsHovered(false)}
        >
          {/* Label */}
          {agendaEdge && data?.label && (
            <span className="rounded bg-[var(--color-background)] px-1 text-xs text-[var(--color-text-secondary)]">{data.label}</span>
          )}
          {!agendaEdge && (data?.label || vm.isEditingLabel) && (
            <div className="mb-1 flex justify-center">
              {vm.isEditingLabel ? (
                <input
                  ref={vm.inputRef}
                  type="text"
                  value={vm.labelText}
                  onChange={(e) => vm.setLabelText(e.target.value)}
                  onBlur={vm.handleLabelBlur}
                  onKeyDown={vm.handleLabelKeyDown}
                  className="rounded border border-primary-500 bg-[var(--color-surface)] px-2 py-0.5 text-xs outline-none"
                />
              ) : (
                <span
                  className="cursor-text rounded bg-[var(--color-surface)] px-2 py-0.5 text-xs text-[var(--color-text-secondary)] shadow-sm"
                  onDoubleClick={vm.handleLabelDoubleClick}
                >
                  {data?.label}
                </span>
              )}
            </div>
          )}

          {/* FE-001 + FE-EDGE-STYLE-001: Edge Style Panel — 선택 시 표시 (다중 노드 선택 시 숨김) */}
          {!agendaEdge && selected && !vm.isEditingLabel && !vm.isMultiNodeSelected && (
            <EdgeStylePanel
              edgeId={id}
              lineStyle={vm.lineStyle}
              lineWidth={data?.lineWidth ?? 'medium'}
              direction={vm.direction}
              edgeType={(data?.edgeType as EdgeShapeType) ?? 'bezier'}
            />
          )}

          {/*
            DS-EDGE-UI-001: 통합 액션 바
            - Add Label(좌) + Delete(우) 수평 분리 — 오조작 방지
            - Delete 기본 회색 → hover 시 빨간색 (불필요한 색 강조 제거)
            - 터치 타겟 h-8(32px) — 기존 h-5(20px) 대비 60% 개선
            - hover or selected 상태에서 표시
          */}
          {!agendaEdge && (vm.isHovered || selected) && !vm.isEditingLabel && !vm.isMultiNodeSelected && (
            <div
              className="mt-1.5 flex items-center overflow-hidden rounded-lg border border-[var(--color-border)] bg-[var(--color-surface)] shadow-md"
              onClick={(e) => e.stopPropagation()}
            >
              {/* Add label — 좌측 (라벨 없을 때만 표시) */}
              {!data?.label && (
                <>
                  <button
                    className={cn(
                      'flex h-8 items-center gap-1.5 px-2.5 text-xs',
                      'text-[var(--color-text-secondary)] transition-colors',
                      'hover:bg-[var(--color-surface-elevated)] hover:text-[var(--color-text-primary)]',
                    )}
                    onClick={(e) => {
                      e.stopPropagation();
                      vm.setIsEditingLabel(true);
                    }}
                    title={t('edge.addLabel')}
                  >
                    <Tag className="h-3 w-3 shrink-0" />
                    <span className="whitespace-nowrap">Add label</span>
                  </button>
                  {/* 구분선 — Add Label | Delete 시각적 분리 */}
                  <div className="h-4 w-px shrink-0 bg-[var(--color-border)]" />
                </>
              )}

              {/* Delete — 우측, 기본 회색 → hover 빨간색 */}
              <button
                className={cn(
                  'flex h-8 min-w-[32px] items-center justify-center px-2',
                  'text-[var(--color-text-tertiary)] transition-colors',
                  'hover:bg-error-500/10 hover:text-error-500',
                )}
                onClick={vm.handleDelete}
                title={t('edge.deleteEdge')}
              >
                <Trash2 className="h-3.5 w-3.5 shrink-0" />
              </button>
            </div>
          )}
        </div>
      </EdgeLabelRenderer>
    </>
  );
}

export default memo(DefaultEdge);
