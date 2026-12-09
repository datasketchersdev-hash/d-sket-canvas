/**
 * useNodeResizeHandling (#984)
 *
 * Manages resize snap guides for all node resize operations.
 * - During resize  : computes & displays guide lines (visual feedback only)
 * - On resize end  : applies the snapped x/y/width/height via updateNode
 *
 * Used in Editor.tsx to provide ResizeSnapContext + resizeGuides for CanvasPanelOverlays.
 */

import { useState, useCallback, useRef } from 'react';
import type { Node } from '@xyflow/react';
import { useCanvasStore } from '@/store/canvasStore';
import { findResizeSnaps, getNodeBounds } from './useSnapGuide';
import type { GuideLine } from './useSnapGuide';
import type { ResizeParams, ResizeEndParams, ResizeSnapContextValue } from './ResizeSnapContext';

export interface UseNodeResizeHandlingReturn {
  resizeGuides: GuideLine[];
  resizeSnapCtx: ResizeSnapContextValue;
}

export function useNodeResizeHandling(nodes: Node[]): UseNodeResizeHandlingReturn {
  const [resizeGuides, setResizeGuides] = useState<GuideLine[]>([]);
  const updateNode = useCanvasStore((s) => s.updateNode);

  // Keep a stable ref to current nodes for use inside callbacks
  const nodesRef = useRef<Node[]>(nodes);
  nodesRef.current = nodes;
  // Track the last resize direction since OnResizeEnd params don't include it
  const lastDirectionRef = useRef<[number, number]>([1, 1]);

  // ── Called every mouse-move while resizing ──────────────────────────────
  // Visual guide update only — no store write to avoid fighting React Flow
  const onResize = useCallback((nodeId: string, params: ResizeParams) => {
    lastDirectionRef.current = params.direction;
    const others = nodesRef.current
      .filter((n) => n.id !== nodeId)
      .map(getNodeBounds);

    const result = findResizeSnaps(
      params.x, params.y, params.width, params.height, params.direction, others,
    );
    setResizeGuides(result.guides);
  }, []);

  // ── Called on mouse-up (resize end) ────────────────────────────────────
  // Applies final snapped dimensions via updateNode
  const onResizeEnd = useCallback((nodeId: string, params: ResizeEndParams) => {
    const others = nodesRef.current
      .filter((n) => n.id !== nodeId)
      .map(getNodeBounds);

    const result = findResizeSnaps(
      params.x, params.y, params.width, params.height, lastDirectionRef.current, others,
    );

    if (result.snapped) {
      updateNode(nodeId, {
        position: { x: result.x, y: result.y },
        width: result.width,
        height: result.height,
        style: { width: result.width, height: result.height },
      } as Parameters<typeof updateNode>[1]);
    }

    setResizeGuides([]);
  }, [updateNode]);

  return {
    resizeGuides,
    resizeSnapCtx: { onResize, onResizeEnd },
  };
}
