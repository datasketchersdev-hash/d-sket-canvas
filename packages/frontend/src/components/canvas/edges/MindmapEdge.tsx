/**
 * MindmapEdge (#80) — S-curve bezier with depth-based thickness
 *
 * - Custom cubic-bezier path (S-curve, not standard quadratic)
 * - Thickness: center→1st 4px, 1st→2nd 2.5px, 2nd+ 1.5px
 * - Parent branch color inheritance via branchColor index
 * - Round linecap for organic feel
 * - 6-color palette matching node colors
 */

import { memo } from 'react';
import { BaseEdge, type EdgeProps } from '@xyflow/react';

import { useMindmapEdge, type MindmapEdgeData } from '@/hooks/useMindmapEdge';

export function MindmapEdge({
  id,
  sourceX,
  sourceY,
  targetX,
  targetY,
  data,
  style,
}: EdgeProps) {
  const vm = useMindmapEdge({
    data: data as MindmapEdgeData | undefined,
    sourceX,
    sourceY,
    targetX,
    targetY,
  });

  return (
    <BaseEdge
      id={id}
      path={vm.edgePath}
      style={{
        ...style,
        stroke: vm.strokeColor,
        strokeWidth: vm.strokeWidth,
        strokeLinecap: 'round',
        strokeLinejoin: 'round',
        opacity: vm.opacity,
        fill: 'none',
        transition: 'stroke-width 0.3s ease, opacity 0.3s ease, stroke 0.3s ease',
      }}
      interactionWidth={16}
    />
  );
}

export default memo(MindmapEdge);
