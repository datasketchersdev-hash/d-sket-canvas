/**
 * ResizeSnapContext (#984)
 *
 * Shares the resize-snap handlers between useNodeResizeHandling (Editor level)
 * and SnapNodeResizer (individual node level) without prop-drilling through
 * every node component.
 */

import { createContext, useContext } from 'react';

export interface ResizeParams {
  x: number;
  y: number;
  width: number;
  height: number;
  direction: [number, number];
}

export interface ResizeEndParams {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface ResizeSnapContextValue {
  /** Called every mouse-move during resize — updates guide lines display. */
  onResize: (nodeId: string, params: ResizeParams) => void;
  /** Called on mouse-up — applies final snap via updateNode + clears guides. */
  onResizeEnd: (nodeId: string, params: ResizeEndParams) => void;
}

export const ResizeSnapContext = createContext<ResizeSnapContextValue | null>(null);

/** Consume in SnapNodeResizer (inside node components). Returns null outside provider. */
export function useResizeSnap(): ResizeSnapContextValue | null {
  return useContext(ResizeSnapContext);
}
