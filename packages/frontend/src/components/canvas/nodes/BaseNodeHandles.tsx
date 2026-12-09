import { memo } from 'react';
import { Handle } from '@xyflow/react';
import { useBaseNodeHandles, type HandlePosition, HANDLE_CLASS } from '@/hooks/useBaseNodeHandles';

/**
 * Shared Handle CSS class for all canvas node handles.
 *
 * - 3×3 circle (desktop) / 6×6 circle (mobile touch) with white border and primary-500 background
 * - Desktop: hidden by default; visible on parent group-hover or when node is selected
 * - Mobile (pointer:coarse): hidden by default (opacity-0); opacity-100 only when node is selected
 *   → 평소엔 핸들이 안 보여 깔끔하고, 선택된 노드에서만 연결 핸들 표시
 */
export { HANDLE_CLASS };

interface BaseNodeHandlesProps {
  /**
   * Which positions to render handles for.
   * Each position renders both a target and a source handle,
   * enabling bidirectional edge connections.
   *
   * Defaults to all four directions: ['top', 'bottom', 'left', 'right'].
   */
  positions?: HandlePosition[];
}

/**
 * Renders bidirectional React Flow handles at specified positions.
 *
 * Each position produces one target + one source handle sharing the same id,
 * which is the standard pattern used across all D-Sket canvas nodes.
 *
 * Usage:
 * ```tsx
 * // All 4 directions (default)
 * <BaseNodeHandles />
 *
 * // Flow start node — bottom only
 * <BaseNodeHandles positions={['bottom']} />
 *
 * // Org profile node — top + bottom only
 * <BaseNodeHandles positions={['top', 'bottom']} />
 * ```
 */
function BaseNodeHandlesImpl({
  positions,
}: BaseNodeHandlesProps) {
  const { handles, handleClass } = useBaseNodeHandles(positions);

  return (
    <>
      {handles.map(({ pos, position }) => (
        <Handle
          key={`target-${pos}`}
          type="target"
          position={position}
          id={pos}
          className={handleClass}
        />
      ))}
      {handles.map(({ pos, position }) => (
        <Handle
          key={`source-${pos}`}
          type="source"
          position={position}
          id={pos}
          className={handleClass}
        />
      ))}
    </>
  );
}

export const BaseNodeHandles = memo(BaseNodeHandlesImpl);
