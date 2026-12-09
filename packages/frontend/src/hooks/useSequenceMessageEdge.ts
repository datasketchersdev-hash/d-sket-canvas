/**
 * useSequenceMessageEdge — ViewModel for `<SequenceMessageEdge>` (#1251, EPIC #1202 Phase 1)
 *
 * Encapsulates the sequence-diagram message arrow's stroke styling and path
 * derivation: isAsync resolution (with `isDashed` legacy fallback), straight
 * path + label coordinates, indigo-500 color, selected-aware stroke width,
 * and the dash pattern for async/response arrows.
 *
 * Pure extraction — `getStraightPath` call shape, `'6 4'` dash pattern,
 * width ladder (selected? 3 : 2), color constant, and the
 * `isAsync ?? isDashed ?? false` precedence are preserved verbatim.
 * Behavior diff vs. View = 0.
 */
import { getStraightPath } from '@xyflow/react';

export const SEQUENCE_EDGE_COLOR = 'var(--color-indigo-500, #6366f1)';

export interface SequenceMessageEdgeData extends Record<string, unknown> {
  label?: string;
  /** true이면 점선 (비동기/응답) */
  isAsync?: boolean;
  /** isAsync 대체 플래그 — 호환성 유지 */
  isDashed?: boolean;
}

export interface UseSequenceMessageEdgeArgs {
  data: SequenceMessageEdgeData | undefined;
  sourceX: number;
  sourceY: number;
  targetX: number;
  targetY: number;
  selected: boolean;
}

export interface UseSequenceMessageEdgeResult {
  isAsync: boolean;
  edgePath: string;
  labelX: number;
  labelY: number;
  color: string;
  strokeWidth: number;
  strokeDasharray: string | undefined;
  label: string | undefined;
}

export function useSequenceMessageEdge({
  data,
  sourceX,
  sourceY,
  targetX,
  targetY,
  selected,
}: UseSequenceMessageEdgeArgs): UseSequenceMessageEdgeResult {
  const isAsync = data?.isAsync ?? data?.isDashed ?? false;

  const [edgePath, labelX, labelY] = getStraightPath({
    sourceX,
    sourceY,
    targetX,
    targetY,
  });

  const strokeWidth = selected ? 3 : 2;
  // 점선: 비동기/응답
  const strokeDasharray = isAsync ? '6 4' : undefined;

  return {
    isAsync,
    edgePath,
    labelX,
    labelY,
    color: SEQUENCE_EDGE_COLOR,
    strokeWidth,
    strokeDasharray,
    label: data?.label,
  };
}
