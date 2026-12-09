import { useCallback, useRef, useState, type MouseEvent as ReactMouseEvent } from 'react';
import type { Node } from '@xyflow/react';

const SNAP_THRESHOLD = 6;
const MIN_RESIZE_SIZE = 10; // guard against degenerate snap that collapses a node

export interface GuideLine {
  orientation: 'vertical' | 'horizontal';
  position: number;
  start: number;
  end: number;
  type: 'edge' | 'center';
}

export interface SnapResult {
  x: number | null;
  y: number | null;
  guides: GuideLine[];
}

export interface ResizeSnapResult {
  x: number;
  y: number;
  width: number;
  height: number;
  snapped: boolean;
  guides: GuideLine[];
}

export interface NodeBounds {
  id: string;
  left: number;
  right: number;
  top: number;
  bottom: number;
  centerX: number;
  centerY: number;
}

export function getNodeBounds(node: Node): NodeBounds {
  const w = node.measured?.width ?? node.width ?? 160;
  const h = node.measured?.height ?? node.height ?? 60;
  const x = node.position.x;
  const y = node.position.y;
  return {
    id: node.id,
    left: x,
    right: x + w,
    top: y,
    bottom: y + h,
    centerX: x + w / 2,
    centerY: y + h / 2,
  };
}

function findSnaps(
  dragging: NodeBounds,
  others: NodeBounds[],
): SnapResult {
  let snapX: number | null = null;
  let snapY: number | null = null;
  let bestDx = SNAP_THRESHOLD + 1;
  let bestDy = SNAP_THRESHOLD + 1;
  const guides: GuideLine[] = [];

  const dragW = dragging.right - dragging.left;
  const dragH = dragging.bottom - dragging.top;

  for (const other of others) {
    // Vertical alignment checks (x-axis snapping)
    const vChecks: { dragVal: number; otherVal: number; type: 'edge' | 'center' }[] = [
      { dragVal: dragging.left, otherVal: other.left, type: 'edge' },
      { dragVal: dragging.right, otherVal: other.right, type: 'edge' },
      { dragVal: dragging.centerX, otherVal: other.centerX, type: 'center' },
      { dragVal: dragging.left, otherVal: other.right, type: 'edge' },
      { dragVal: dragging.right, otherVal: other.left, type: 'edge' },
    ];

    for (const check of vChecks) {
      const diff = Math.abs(check.dragVal - check.otherVal);
      if (diff < bestDx) {
        bestDx = diff;
        snapX = dragging.left + (check.otherVal - check.dragVal);
      }
    }

    // Horizontal alignment checks (y-axis snapping)
    const hChecks: { dragVal: number; otherVal: number; type: 'edge' | 'center' }[] = [
      { dragVal: dragging.top, otherVal: other.top, type: 'edge' },
      { dragVal: dragging.bottom, otherVal: other.bottom, type: 'edge' },
      { dragVal: dragging.centerY, otherVal: other.centerY, type: 'center' },
      { dragVal: dragging.top, otherVal: other.bottom, type: 'edge' },
      { dragVal: dragging.bottom, otherVal: other.top, type: 'edge' },
    ];

    for (const check of hChecks) {
      const diff = Math.abs(check.dragVal - check.otherVal);
      if (diff < bestDy) {
        bestDy = diff;
        snapY = dragging.top + (check.otherVal - check.dragVal);
      }
    }
  }

  if (bestDx > SNAP_THRESHOLD) snapX = null;
  if (bestDy > SNAP_THRESHOLD) snapY = null;

  // Build guide lines for the snapped position
  const snappedBounds: NodeBounds = {
    id: dragging.id,
    left: snapX ?? dragging.left,
    right: (snapX ?? dragging.left) + dragW,
    top: snapY ?? dragging.top,
    bottom: (snapY ?? dragging.top) + dragH,
    centerX: (snapX ?? dragging.left) + dragW / 2,
    centerY: (snapY ?? dragging.top) + dragH / 2,
  };

  if (snapX !== null) {
    for (const other of others) {
      const vAligned = [
        { drag: snappedBounds.left, other: other.left, type: 'edge' as const },
        { drag: snappedBounds.right, other: other.right, type: 'edge' as const },
        { drag: snappedBounds.centerX, other: other.centerX, type: 'center' as const },
        { drag: snappedBounds.left, other: other.right, type: 'edge' as const },
        { drag: snappedBounds.right, other: other.left, type: 'edge' as const },
      ];
      for (const a of vAligned) {
        if (Math.abs(a.drag - a.other) < 1) {
          const minY = Math.min(snappedBounds.top, other.top);
          const maxY = Math.max(snappedBounds.bottom, other.bottom);
          guides.push({
            orientation: 'vertical',
            position: a.other,
            start: minY - 10,
            end: maxY + 10,
            type: a.type,
          });
        }
      }
    }
  }

  if (snapY !== null) {
    for (const other of others) {
      const hAligned = [
        { drag: snappedBounds.top, other: other.top, type: 'edge' as const },
        { drag: snappedBounds.bottom, other: other.bottom, type: 'edge' as const },
        { drag: snappedBounds.centerY, other: other.centerY, type: 'center' as const },
        { drag: snappedBounds.top, other: other.bottom, type: 'edge' as const },
        { drag: snappedBounds.bottom, other: other.top, type: 'edge' as const },
      ];
      for (const a of hAligned) {
        if (Math.abs(a.drag - a.other) < 1) {
          const minX = Math.min(snappedBounds.left, other.left);
          const maxX = Math.max(snappedBounds.right, other.right);
          guides.push({
            orientation: 'horizontal',
            position: a.other,
            start: minX - 10,
            end: maxX + 10,
            type: a.type,
          });
        }
      }
    }
  }

  return { x: snapX, y: snapY, guides };
}

// ── Resize snap ───────────────────────────────────────────────────────────────
// Computes snap guides for the edges being dragged during a node resize.
// `direction` is a string from @xyflow/react ResizeDirection, e.g. 'right', 'bottomLeft'.

type SnapCandidate = { target: number; diff: number; bounds: NodeBounds; type: 'edge' | 'center' };

export function findResizeSnaps(
  x: number,
  y: number,
  width: number,
  height: number,
  direction: [number, number],
  others: NodeBounds[],
): ResizeSnapResult {
  const snapRight = direction[0] === 1;
  const snapLeft = direction[0] === -1;
  const snapBottom = direction[1] === 1;
  const snapTop = direction[1] === -1;

  const rightEdge = x + width;
  const bottomEdge = y + height;

  let snappedX = x;
  let snappedY = y;
  let snappedW = width;
  let snappedH = height;
  const guides: GuideLine[] = [];

  let bestRight: SnapCandidate | null = null;
  let bestLeft: SnapCandidate | null = null;
  let bestBottom: SnapCandidate | null = null;
  let bestTop: SnapCandidate | null = null;

  for (const other of others) {
    const vTargets: [number, 'edge' | 'center'][] = [
      [other.left, 'edge'],
      [other.right, 'edge'],
      [other.centerX, 'center'],
    ];
    const hTargets: [number, 'edge' | 'center'][] = [
      [other.top, 'edge'],
      [other.bottom, 'edge'],
      [other.centerY, 'center'],
    ];

    if (snapRight) {
      for (const [target, type] of vTargets) {
        const diff = Math.abs(rightEdge - target);
        if (diff < SNAP_THRESHOLD && (!bestRight || diff < bestRight.diff)) {
          bestRight = { target, diff, bounds: other, type };
        }
      }
    }
    if (snapLeft) {
      for (const [target, type] of vTargets) {
        const diff = Math.abs(x - target);
        if (diff < SNAP_THRESHOLD && (!bestLeft || diff < bestLeft.diff)) {
          bestLeft = { target, diff, bounds: other, type };
        }
      }
    }
    if (snapBottom) {
      for (const [target, type] of hTargets) {
        const diff = Math.abs(bottomEdge - target);
        if (diff < SNAP_THRESHOLD && (!bestBottom || diff < bestBottom.diff)) {
          bestBottom = { target, diff, bounds: other, type };
        }
      }
    }
    if (snapTop) {
      for (const [target, type] of hTargets) {
        const diff = Math.abs(y - target);
        if (diff < SNAP_THRESHOLD && (!bestTop || diff < bestTop.diff)) {
          bestTop = { target, diff, bounds: other, type };
        }
      }
    }
  }

  if (bestRight) {
    const newW = bestRight.target - x;
    if (newW >= MIN_RESIZE_SIZE) {
      snappedW = newW;
      const minY = Math.min(y, bestRight.bounds.top);
      const maxY = Math.max(y + height, bestRight.bounds.bottom);
      guides.push({ orientation: 'vertical', position: bestRight.target, start: minY - 10, end: maxY + 10, type: bestRight.type });
    }
  }
  if (bestLeft) {
    const newW = (x + width) - bestLeft.target;
    if (newW >= MIN_RESIZE_SIZE) {
      snappedX = bestLeft.target;
      snappedW = newW;
      const minY = Math.min(y, bestLeft.bounds.top);
      const maxY = Math.max(y + height, bestLeft.bounds.bottom);
      guides.push({ orientation: 'vertical', position: bestLeft.target, start: minY - 10, end: maxY + 10, type: bestLeft.type });
    }
  }
  if (bestBottom) {
    const newH = bestBottom.target - y;
    if (newH >= MIN_RESIZE_SIZE) {
      snappedH = newH;
      const minX = Math.min(x, bestBottom.bounds.left);
      const maxX = Math.max(x + width, bestBottom.bounds.right);
      guides.push({ orientation: 'horizontal', position: bestBottom.target, start: minX - 10, end: maxX + 10, type: bestBottom.type });
    }
  }
  if (bestTop) {
    const newH = (y + height) - bestTop.target;
    if (newH >= MIN_RESIZE_SIZE) {
      snappedY = bestTop.target;
      snappedH = newH;
      const minX = Math.min(x, bestTop.bounds.left);
      const maxX = Math.max(x + width, bestTop.bounds.right);
      guides.push({ orientation: 'horizontal', position: bestTop.target, start: minX - 10, end: maxX + 10, type: bestTop.type });
    }
  }

  return { x: snappedX, y: snappedY, width: snappedW, height: snappedH, snapped: guides.length > 0, guides };
}

// ─────────────────────────────────────────────────────────────────────────────

export function useSnapGuide(nodes: Node[]) {
  const [guides, setGuides] = useState<GuideLine[]>([]);
  const otherBoundsRef = useRef<NodeBounds[]>([]);

  const onDragStart = useCallback(
    (_evt: ReactMouseEvent | MouseEvent, dragNode: Node) => {
      otherBoundsRef.current = nodes
        .filter((n) => n.id !== dragNode.id)
        .map(getNodeBounds);
    },
    [nodes],
  );

  const onDrag = useCallback(
    (_evt: ReactMouseEvent | MouseEvent, dragNode: Node): { x: number; y: number } | null => {
      const dragBounds = getNodeBounds(dragNode);
      const result = findSnaps(dragBounds, otherBoundsRef.current);
      setGuides(result.guides);

      if (result.x !== null || result.y !== null) {
        return {
          x: result.x ?? dragNode.position.x,
          y: result.y ?? dragNode.position.y,
        };
      }
      return null;
    },
    [],
  );

  const onDragStop = useCallback(() => {
    setGuides([]);
    otherBoundsRef.current = [];
  }, []);

  return { guides, onDragStart, onDrag, onDragStop };
}
