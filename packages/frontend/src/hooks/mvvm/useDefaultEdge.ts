/**
 * useDefaultEdge — #1215 MVVM ViewModel
 *
 * DefaultEdge 컴포넌트의 비즈니스 로직:
 * - isHovered / isEditingLabel / labelText 상태
 * - 엣지 경로 파생 (getBezierPath / getStraightPath / getSmoothStepPath)
 * - strokeColor / lineStyle / strokeDasharray / baseStroke / direction 파생
 * - arrowMarker / isMultiNodeSelected 파생
 * - labelText 동기화 / input 포커스 (useEffect)
 * - handleDelete / handleLabelDoubleClick / handleLabelBlur / handleLabelKeyDown
 */

import { useState, useRef, useEffect, useCallback } from 'react';
import type { KeyboardEvent, MouseEvent, RefObject } from 'react';
import {
  getBezierPath,
  getStraightPath,
  getSmoothStepPath,
  useReactFlow,
  type Position,
} from '@xyflow/react';
import type { CanvasEdge, EdgeDirection, EdgeLineStyle, EdgeLineWidth } from '@/types';
import { useCanvasActions, useCanvasSelection } from '@/store/canvasStore';
import { resolveCanvasColor } from '@/lib/constants/colors';

// ── Types ─────────────────────────────────────────────────────────────────────

export type EdgeShapeType = 'bezier' | 'straight' | 'smoothstep' | 'step';

export interface UseDefaultEdgeOptions {
  id: string;
  sourceX: number;
  sourceY: number;
  targetX: number;
  targetY: number;
  sourcePosition: Position;
  targetPosition: Position;
  data: CanvasEdge['data'] | undefined;
}

export interface UseDefaultEdgeResult {
  // Hover / label editing state
  isHovered: boolean;
  setIsHovered: (v: boolean) => void;
  isEditingLabel: boolean;
  setIsEditingLabel: (v: boolean) => void;
  labelText: string;
  setLabelText: (v: string) => void;
  inputRef: RefObject<HTMLInputElement>;
  // Derived display values
  isMultiNodeSelected: boolean;
  edgePath: string;
  labelX: number;
  labelY: number;
  strokeColor: string | undefined;
  lineStyle: EdgeLineStyle;
  strokeDasharray: string | undefined;
  baseStroke: number;
  direction: EdgeDirection;
  arrowMarker: string;
  arrowMarkerStart: string;
  showMarkerEnd: boolean;
  showMarkerStart: boolean;
  // Handlers
  handleDelete: (e: MouseEvent) => void;
  handleLabelDoubleClick: (e: MouseEvent) => void;
  handleLabelBlur: () => void;
  handleLabelKeyDown: (e: KeyboardEvent) => void;
}

// ── Hook ──────────────────────────────────────────────────────────────────────

export function useDefaultEdge({
  id,
  sourceX,
  sourceY,
  targetX,
  targetY,
  sourcePosition,
  targetPosition,
  data,
}: UseDefaultEdgeOptions): UseDefaultEdgeResult {
  const [isHovered, setIsHovered] = useState(false);
  const [isEditingLabel, setIsEditingLabel] = useState(false);
  const [labelText, setLabelText] = useState(data?.label ?? '');
  const inputRef = useRef<HTMLInputElement>(null);
  const { deleteEdges, updateEdge } = useCanvasActions();
  const { selectedNodeIds } = useCanvasSelection();
  const { getEdge } = useReactFlow();

  // 다중 노드 선택 시 엣지 UI(스타일 패널, 액션 바) 숨김
  const isMultiNodeSelected = selectedNodeIds.length >= 2;

  // FE-EDGE-STYLE-001: 4종 지원 — bezier / straight / smoothstep / step
  let edgePath: string;
  let labelX: number;
  let labelY: number;

  if (data?.edgeType === 'straight') {
    [edgePath, labelX, labelY] = getStraightPath({ sourceX, sourceY, targetX, targetY });
  } else if (data?.edgeType === 'smoothstep') {
    [edgePath, labelX, labelY] = getSmoothStepPath({ sourceX, sourceY, sourcePosition, targetX, targetY, targetPosition });
  } else if (data?.edgeType === 'step') {
    // step = smoothstep + borderRadius:0 → 완전 직각 꺽은선
    [edgePath, labelX, labelY] = getSmoothStepPath({ sourceX, sourceY, sourcePosition, targetX, targetY, targetPosition, borderRadius: 0 });
  } else {
    // 기본: bezier (곡선)
    [edgePath, labelX, labelY] = getBezierPath({ sourceX, sourceY, sourcePosition, targetX, targetY, targetPosition });
  }

  const strokeColor = data?.diagramMode === 'meeting-agenda' && data.color && /^#[\da-f]{6}$/i.test(data.color)
    ? data.color : resolveCanvasColor(data?.color);

  // --- FE-001: 선 종류 (lineStyle) ---
  const lineStyle: EdgeLineStyle = data?.lineStyle ?? (data?.dashed ? 'dashed' : 'solid');
  const strokeDasharray =
    lineStyle === 'dotted' ? '2 5' :
    lineStyle === 'dashed'  ? '8 5' :
    undefined;

  // --- FE-001: 선 굵기 (lineWidth) ---
  const lineWidthPx: Record<EdgeLineWidth, number> = { thin: 1, medium: 2, thick: 4 };
  const baseStroke = lineWidthPx[data?.lineWidth ?? 'medium'];

  // --- FE-001: 방향 (direction) ---
  const direction: EdgeDirection =
    data?.direction ??
    (data?.fromEnd === 'none' && data?.toEnd === 'none' ? 'none' :
     data?.fromEnd === 'arrow' && data?.toEnd === 'arrow' ? 'both' : 'forward');

  const arrowMarker      = `url(#${id}-arrow)`;
  const arrowMarkerStart = `url(#${id}-arrow-start)`;
  const showMarkerEnd   = direction === 'forward' || direction === 'both';
  const showMarkerStart = direction === 'both';

  useEffect(() => {
    setLabelText(data?.label ?? '');
  }, [data?.label]);

  useEffect(() => {
    if (isEditingLabel && inputRef.current) {
      inputRef.current.focus();
      inputRef.current.select();
    }
  }, [isEditingLabel]);

  const handleDelete = useCallback(
    (e: MouseEvent) => {
      e.stopPropagation();
      deleteEdges([id]);
    },
    [id, deleteEdges],
  );

  const handleLabelDoubleClick = useCallback((e: MouseEvent) => {
    e.stopPropagation();
    setIsEditingLabel(true);
  }, []);

  const handleLabelBlur = useCallback(() => {
    setIsEditingLabel(false);
    const edge = getEdge(id);
    if (edge && labelText !== data?.label) {
      updateEdge(id, { data: { ...edge.data, label: labelText } });
    }
  }, [id, data?.label, labelText, updateEdge, getEdge]);

  const handleLabelKeyDown = useCallback(
    (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setIsEditingLabel(false);
        setLabelText(data?.label ?? '');
      }
      if (e.key === 'Enter') {
        handleLabelBlur();
      }
      e.stopPropagation();
    },
    [data?.label, handleLabelBlur],
  );

  return {
    isHovered,
    setIsHovered,
    isEditingLabel,
    setIsEditingLabel,
    labelText,
    setLabelText,
    inputRef,
    isMultiNodeSelected,
    edgePath,
    labelX,
    labelY,
    strokeColor,
    lineStyle,
    strokeDasharray,
    baseStroke,
    direction,
    arrowMarker,
    arrowMarkerStart,
    showMarkerEnd,
    showMarkerStart,
    handleDelete,
    handleLabelDoubleClick,
    handleLabelBlur,
    handleLabelKeyDown,
  };
}
