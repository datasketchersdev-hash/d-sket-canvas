/**
 * SnapNodeResizer (#984)
 *
 * Drop-in replacement for @xyflow/react NodeResizer that adds resize snap
 * guidelines. Intercepts onResize / onResizeEnd, reports to ResizeSnapContext,
 * then forwards to any existing callbacks the node may have provided.
 *
 * Usage: replace <NodeResizer ...> with <SnapNodeResizer ...> in each node.
 * All existing NodeResizer props are forwarded unchanged.
 */

import { type ComponentProps } from 'react';
import { NodeResizer } from '@xyflow/react';

import { useSnapNodeResizer } from '@/hooks/useSnapNodeResizer';

type SnapNodeResizerProps = ComponentProps<typeof NodeResizer>;

export function SnapNodeResizer({ onResize, onResizeEnd, ...rest }: SnapNodeResizerProps) {
  const { handleResize, handleResizeEnd } = useSnapNodeResizer({ onResize, onResizeEnd });

  return (
    <NodeResizer
      {...rest}
      onResize={handleResize}
      onResizeEnd={handleResizeEnd}
    />
  );
}
