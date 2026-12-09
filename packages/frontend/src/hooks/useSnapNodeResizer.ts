/**
 * useSnapNodeResizer — ViewModel for `<SnapNodeResizer>` (#1258, EPIC #1202 Phase 1)
 *
 * Bridges React Flow's NodeResizer events into ResizeSnapContext while
 * forwarding to any caller-supplied handlers. Owns: node-id lookup, snap
 * context lookup, and the two memoised resize callbacks.
 *
 * Pure extraction — handler bodies, dispatch order (context first, then
 * caller), nodeId `?? ''` fallback, and the {x,y,width,height} subset passed
 * to onResizeEnd are preserved verbatim. Behavior diff vs. View = 0.
 */
import { useCallback } from 'react';
import { useNodeId, type OnResize, type OnResizeEnd } from '@xyflow/react';

import { useResizeSnap, type ResizeParams } from '@/hooks/ResizeSnapContext';

export interface UseSnapNodeResizerArgs {
  onResize?: OnResize;
  onResizeEnd?: OnResizeEnd;
}

export interface UseSnapNodeResizerResult {
  handleResize: OnResize;
  handleResizeEnd: OnResizeEnd;
}

export function useSnapNodeResizer({
  onResize,
  onResizeEnd,
}: UseSnapNodeResizerArgs): UseSnapNodeResizerResult {
  const nodeId = useNodeId() ?? '';
  const ctx = useResizeSnap();

  const handleResize: OnResize = useCallback(
    (e, params) => {
      ctx?.onResize(nodeId, params as unknown as ResizeParams);
      onResize?.(e, params);
    },
    [ctx, nodeId, onResize],
  );

  const handleResizeEnd: OnResizeEnd = useCallback(
    (e, params) => {
      ctx?.onResizeEnd(nodeId, {
        x: params.x,
        y: params.y,
        width: params.width,
        height: params.height,
      });
      onResizeEnd?.(e, params);
    },
    [ctx, nodeId, onResizeEnd],
  );

  return { handleResize, handleResizeEnd };
}
