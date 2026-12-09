/**
 * resolveNodePlacement — AI node spatial collision resolution (#1101)
 *
 * Checks if a new node's bounding box overlaps existing nodes.
 * If collision detected, nudges the node to the nearest free space.
 * Grid-snaps to 20px increments for visual consistency.
 */

interface BBox {
  x: number;
  y: number;
  w: number;
  h: number;
}

const GRID = 20;
const PADDING = 16; // gap between nodes

function snap(v: number): number {
  return Math.round(v / GRID) * GRID;
}

function getBBox(pos: { x: number; y: number }, width = 200, height = 80): BBox {
  return { x: pos.x, y: pos.y, w: width, h: height };
}

function overlaps(a: BBox, b: BBox): boolean {
  return !(
    a.x + a.w + PADDING <= b.x ||
    b.x + b.w + PADDING <= a.x ||
    a.y + a.h + PADDING <= b.y ||
    b.y + b.h + PADDING <= a.y
  );
}

export interface NodeLike {
  position: { x: number; y: number };
  width?: number;
  height?: number;
}

/**
 * Resolve placement for a new node, avoiding overlap with existing nodes.
 * Returns the adjusted position (grid-snapped).
 *
 * Strategy: spiral outward from the intended position in 4 directions,
 * checking each candidate until a free slot is found.
 */
export function resolveNodePlacement(
  newNode: NodeLike,
  existingNodes: NodeLike[],
): { x: number; y: number } {
  const newW = newNode.width ?? 200;
  const newH = newNode.height ?? 80;
  const newBox = getBBox(newNode.position, newW, newH);

  const boxes = existingNodes.map((n) =>
    getBBox(n.position, n.width ?? 200, n.height ?? 80),
  );

  // Quick check: no collision → return as-is (grid-snapped)
  if (!boxes.some((b) => overlaps(newBox, b))) {
    return { x: snap(newNode.position.x), y: snap(newNode.position.y) };
  }

  // Spiral search: check positions in expanding rings
  const step = GRID * 2; // 40px per step
  for (let radius = step; radius <= 2000; radius += step) {
    // Try 4 directions: right, below, left, above
    const candidates = [
      { x: newNode.position.x + radius, y: newNode.position.y },
      { x: newNode.position.x, y: newNode.position.y + radius },
      { x: newNode.position.x - radius, y: newNode.position.y },
      { x: newNode.position.x, y: newNode.position.y - radius },
      // Diagonals
      { x: newNode.position.x + radius, y: newNode.position.y + radius },
      { x: newNode.position.x - radius, y: newNode.position.y + radius },
    ];

    for (const candidate of candidates) {
      const box = getBBox(candidate, newW, newH);
      if (!boxes.some((b) => overlaps(box, b))) {
        return { x: snap(candidate.x), y: snap(candidate.y) };
      }
    }
  }

  // Fallback: place far to the right
  const maxX = Math.max(0, ...boxes.map((b) => b.x + b.w));
  return { x: snap(maxX + PADDING * 2), y: snap(newNode.position.y) };
}
