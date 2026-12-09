/**
 * useMindmapEdge — ViewModel for `<MindmapEdge>` (#1256, EPIC #1202 Phase 1)
 *
 * Encapsulates the depth-driven stroke styling, the 6-color branch palette
 * lookup with default fallback, and the S-curve cubic bezier path builder.
 * View becomes pure render over <BaseEdge>.
 *
 * Pure extraction — palette values, thickness ladder (4/2.5/1.5), opacity
 * ladder (1.0/0.85/0.7), and the bezier formula `C midX,sy midX,ty tx,ty`
 * are preserved verbatim. Behavior diff vs. View = 0.
 */

/** #80: 6-color rotation matching spec. */
export const BRANCH_COLORS: Record<number, string> = {
  1: 'var(--color-indigo-700, #4F46E5)',
  2: 'var(--color-emerald-600, #059669)',
  3: 'var(--color-amber-600, #D97706)',
  4: 'var(--color-red-600, #DC2626)',
  5: 'var(--color-violet-700, #7C3AED)',
  6: 'var(--color-cyan-600, #0891B2)',
};

export const DEFAULT_MINDMAP_EDGE_COLOR = 'var(--color-indigo-500, #6366f1)';

export interface MindmapEdgeData extends Record<string, unknown> {
  depth?: number;
  branchColor?: number;
}

/**
 * Build S-curve cubic bezier path between two points. Creates a smooth
 * organic curve that flows horizontally then curves to target.
 */
export function buildSCurvePath(
  sx: number, sy: number,
  tx: number, ty: number,
): string {
  const dx = tx - sx;
  const midX = sx + dx * 0.5;
  return `M ${sx} ${sy} C ${midX} ${sy}, ${midX} ${ty}, ${tx} ${ty}`;
}

export interface UseMindmapEdgeArgs {
  data: MindmapEdgeData | undefined;
  sourceX: number;
  sourceY: number;
  targetX: number;
  targetY: number;
}

export interface UseMindmapEdgeResult {
  edgePath: string;
  strokeColor: string;
  strokeWidth: number;
  opacity: number;
}

export function useMindmapEdge({
  data,
  sourceX,
  sourceY,
  targetX,
  targetY,
}: UseMindmapEdgeArgs): UseMindmapEdgeResult {
  const depth = data?.depth ?? 0;

  // #80: thickness + opacity decrease with depth.
  const strokeWidth = depth === 0 ? 4 : depth === 1 ? 2.5 : 1.5;
  const opacity = depth === 0 ? 1.0 : depth === 1 ? 0.85 : 0.7;

  // Color from parent branch (palette lookup with fallback).
  const colorIndex = data?.branchColor;
  const strokeColor =
    colorIndex !== undefined
      ? (BRANCH_COLORS[colorIndex] ?? DEFAULT_MINDMAP_EDGE_COLOR)
      : DEFAULT_MINDMAP_EDGE_COLOR;

  const edgePath = buildSCurvePath(sourceX, sourceY, targetX, targetY);

  return { edgePath, strokeColor, strokeWidth, opacity };
}
