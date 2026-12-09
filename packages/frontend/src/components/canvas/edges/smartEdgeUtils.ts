/**
 * Smart Edge Handle Utilities
 *
 * Pure functions for computing the optimal source/target handle position
 * (top / right / bottom / left) based on the relative positions of two nodes.
 *
 * Algorithm:
 *   1. Compute the atan2 angle from source center → target center.
 *   2. Map that angle to one of 4 equal 90° sectors → source side.
 *   3. Reverse the angle to get the sector the target faces toward source.
 */

import { Position, type Node } from '@xyflow/react';

// ── Types ────────────────────────────────────────────────────────────────────

export type HandleSide = 'top' | 'right' | 'bottom' | 'left';

// ── Constants ────────────────────────────────────────────────────────────────

/** Maps a HandleSide string to the React Flow Position enum. */
export const SIDE_TO_POSITION: Record<HandleSide, Position> = {
  top:    Position.Top,
  right:  Position.Right,
  bottom: Position.Bottom,
  left:   Position.Left,
};

/**
 * Fallback dimensions used when a node hasn't been measured yet
 * (e.g., during the first render before React Flow measures the DOM).
 */
const DEFAULT_WIDTH  = 150;
const DEFAULT_HEIGHT =  50;

// ── Helpers ──────────────────────────────────────────────────────────────────

/** Returns the rendered width of a node, with a safe fallback. */
function nodeWidth(node: Node): number {
  return node.measured?.width ?? node.width ?? DEFAULT_WIDTH;
}

/** Returns the rendered height of a node, with a safe fallback. */
function nodeHeight(node: Node): number {
  return node.measured?.height ?? node.height ?? DEFAULT_HEIGHT;
}

// ── Public API ───────────────────────────────────────────────────────────────

/**
 * Maps an atan2 angle (degrees, range −180..180) to the node face the edge
 * should exit through.
 *
 * Sector boundaries (four equal 90° quadrants):
 *   right:  −45 ≤ angle < 45
 *   bottom:  45 ≤ angle < 135
 *   top:   −135 ≤ angle < −45
 *   left:   everything else  (|angle| ≥ 135)
 */
export function angleToSide(angleDeg: number): HandleSide {
  if (angleDeg >= -45  && angleDeg < 45)  return 'right';
  if (angleDeg >= 45   && angleDeg < 135) return 'bottom';
  if (angleDeg >= -135 && angleDeg < -45) return 'top';
  return 'left';
}

/**
 * Returns the center (cx, cy) of a node in canvas coordinates.
 * Uses `measured` dimensions when available, then falls back to `width`/`height`,
 * and finally to the compile-time defaults.
 */
export function nodeCenter(node: Node): { cx: number; cy: number } {
  return {
    cx: node.position.x + nodeWidth(node)  / 2,
    cy: node.position.y + nodeHeight(node) / 2,
  };
}

/**
 * Returns the canvas (x, y) of the handle at `side` on the given node.
 * The handle is placed at the midpoint of that face.
 *
 * @example
 *   // Node at (100, 200), 120 × 60
 *   getHandleXY(node, 'right')  // → { x: 220, y: 230 }
 *   getHandleXY(node, 'bottom') // → { x: 160, y: 260 }
 */
export function getHandleXY(
  node: Node,
  side: HandleSide,
): { x: number; y: number } {
  const w = nodeWidth(node);
  const h = nodeHeight(node);
  const { x, y } = node.position;

  switch (side) {
    case 'top':    return { x: x + w / 2, y };
    case 'bottom': return { x: x + w / 2, y: y + h };
    case 'left':   return { x,            y: y + h / 2 };
    case 'right':  return { x: x + w,     y: y + h / 2 };
  }
}

/**
 * Determines the optimal exit side for the source handle and entry side for
 * the target handle, based on the relative positions of the two node centers.
 *
 * - The **source** handle faces toward the target.
 * - The **target** handle faces toward the source (reverse direction).
 *
 * This function is intentionally pure so that it is easy to unit-test.
 */
export function getSmartHandleSides(
  sourceNode: Node,
  targetNode: Node,
): { sourceSide: HandleSide; targetSide: HandleSide } {
  const sc = nodeCenter(sourceNode);
  const tc = nodeCenter(targetNode);

  const angleDeg =
    Math.atan2(tc.cy - sc.cy, tc.cx - sc.cx) * (180 / Math.PI);

  const sourceSide = angleToSide(angleDeg);

  // Reverse angle: from target center toward source center
  const reverseAngle = angleDeg >= 0 ? angleDeg - 180 : angleDeg + 180;
  const targetSide = angleToSide(reverseAngle);

  return { sourceSide, targetSide };
}

/**
 * Decision-tree routing keeps parent edges readable by avoiding top-side exits.
 *
 * Source side policy:
 * - child mostly below parent: bottom
 * - child on right branch: right
 * - child on left branch: left
 *
 * Target side mirrors the source side so side branches do not bend back into a
 * top-down-only shape.
 */
export function getDecisionTreeHandleSides(
  sourceNode: Node,
  targetNode: Node,
): { sourceSide: HandleSide; targetSide: HandleSide } {
  const sc = nodeCenter(sourceNode);
  const tc = nodeCenter(targetNode);
  const dx = tc.cx - sc.cx;
  const dy = tc.cy - sc.cy;

  if (dy > Math.abs(dx) * 0.5) {
    return { sourceSide: 'bottom', targetSide: 'top' };
  }

  if (dx >= 0) {
    return { sourceSide: 'right', targetSide: 'left' };
  }

  return { sourceSide: 'left', targetSide: 'right' };
}
