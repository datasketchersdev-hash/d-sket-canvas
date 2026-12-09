/**
 * useFlowchartStepEdge — #1250 MVVM ViewModel
 *
 * FlowchartStepEdge 컴포넌트의 비즈니스 로직 캡슐화:
 * - data 에서 label / branchType 파싱
 * - getSmoothStepPath 으로 edgePath / labelX / labelY 계산 (borderRadius: 8)
 * - selected 상태 → strokeColor / strokeWidth
 * - branchType (yes/no/default) → labelColor 클래스 매핑
 *
 * View(FlowchartStepEdge.tsx) 는 이 훅 결과만 소비.
 */

import { getSmoothStepPath, type Position } from '@xyflow/react';

export interface FlowchartStepEdgeData extends Record<string, unknown> {
  label?: string;
  /** Yes/No 분기 라벨 색상 */
  branchType?: 'yes' | 'no' | 'default';
}

export interface UseFlowchartStepEdgeOptions {
  sourceX: number;
  sourceY: number;
  targetX: number;
  targetY: number;
  sourcePosition: Position;
  targetPosition: Position;
  selected?: boolean;
  data?: unknown;
}

export interface UseFlowchartStepEdgeResult {
  label?: string;
  branchType: 'yes' | 'no' | 'default';
  edgePath: string;
  labelX: number;
  labelY: number;
  strokeColor: string;
  strokeWidth: number;
  labelColor: string;
}

const STROKE_COLOR_SELECTED = 'var(--color-primary-500)';
const STROKE_COLOR_DEFAULT = 'var(--color-border-strong)';

const LABEL_COLOR_YES =
  'bg-green-100 text-green-700 border-green-300 dark:bg-green-950 dark:text-green-400 dark:border-green-700';
const LABEL_COLOR_NO =
  'bg-red-100 text-red-700 border-red-300 dark:bg-red-950 dark:text-red-400 dark:border-red-700';
const LABEL_COLOR_DEFAULT =
  'bg-[var(--color-surface)] text-[var(--color-text-secondary)] border-[var(--color-border)]';

export function useFlowchartStepEdge({
  sourceX,
  sourceY,
  targetX,
  targetY,
  sourcePosition,
  targetPosition,
  selected,
  data,
}: UseFlowchartStepEdgeOptions): UseFlowchartStepEdgeResult {
  const edgeData = data as FlowchartStepEdgeData | undefined;
  const label = edgeData?.label;
  const branchType = edgeData?.branchType ?? 'default';

  const [edgePath, labelX, labelY] = getSmoothStepPath({
    sourceX,
    sourceY,
    sourcePosition,
    targetX,
    targetY,
    targetPosition,
    borderRadius: 8,
  });

  const strokeColor = selected ? STROKE_COLOR_SELECTED : STROKE_COLOR_DEFAULT;
  const strokeWidth = selected ? 2.5 : 2;

  const labelColor =
    branchType === 'yes'
      ? LABEL_COLOR_YES
      : branchType === 'no'
        ? LABEL_COLOR_NO
        : LABEL_COLOR_DEFAULT;

  return {
    label,
    branchType,
    edgePath,
    labelX,
    labelY,
    strokeColor,
    strokeWidth,
    labelColor,
  };
}
