/**
 * useBaseNodeHandles — BaseNodeHandles ViewModel 훅 (#1264)
 *
 * MVVM Phase 1: canvas/nodes/BaseNodeHandles 비즈 로직을 View에서 분리.
 * - 기본 positions 적용
 * - HandlePosition → Position 매핑
 * - 렌더링에 필요한 핸들 데이터 배열 반환
 */

import { Position } from '@xyflow/react';

// ── types & constants (View 파일에서 이동) ────────────────────────────────────

export type HandlePosition = 'top' | 'bottom' | 'left' | 'right';

export const HANDLE_CLASS =
  '!h-3 !w-3 !border-2 !border-[var(--color-surface)] !bg-primary-500 opacity-0 transition-opacity group-hover:opacity-100 [.react-flow__node.selected_&]:!opacity-100 [@media(pointer:coarse)]:!h-6 [@media(pointer:coarse)]:!w-6';

const POSITION_MAP: Record<HandlePosition, Position> = {
  top: Position.Top,
  bottom: Position.Bottom,
  left: Position.Left,
  right: Position.Right,
};

const DEFAULT_POSITIONS: HandlePosition[] = ['top', 'bottom', 'left', 'right'];

// ── ViewModel interface ────────────────────────────────────────────────────────

export interface ResolvedHandle {
  pos: HandlePosition;
  position: Position;
}

export interface UseBaseNodeHandlesReturn {
  handles: ResolvedHandle[];
  handleClass: string;
}

// ── hook ──────────────────────────────────────────────────────────────────────

export function useBaseNodeHandles(
  positions?: HandlePosition[],
): UseBaseNodeHandlesReturn {
  const resolved = positions ?? DEFAULT_POSITIONS;

  const handles: ResolvedHandle[] = resolved.map((pos) => ({
    pos,
    position: POSITION_MAP[pos],
  }));

  return { handles, handleClass: HANDLE_CLASS };
}
