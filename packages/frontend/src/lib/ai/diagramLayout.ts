/**
 * diagramLayout.ts (#945)
 *
 * Dagre-based FE layout engine for AI-generated diagrams.
 *
 * - applyDiagramLayout: takes nodes/edges + diagramType, returns repositioned nodes
 * - Uses @dagrejs/dagre for tree/hierarchical layouts
 * - Custom radial layout for mindmaps
 * - Grid fallback for types without clear hierarchy
 * - computePlacementOffset: avoids overlap with existing canvas nodes
 */

import dagre from '@dagrejs/dagre';
import type { DiagramType } from '@/types/ai/generation';
import type { CanvasNode, CanvasEdge } from '@/types';

// ─── Public API ──────────────────────────────────────────────────────────────

export interface LayoutResult {
  nodes: CanvasNode[];
  edges: CanvasEdge[];
}

/**
 * Apply diagram-type-specific layout to AI-generated nodes/edges.
 * Returns new node array with updated positions (edges unchanged).
 */
export function applyDiagramLayout(
  nodes: CanvasNode[],
  edges: CanvasEdge[],
  diagramType: DiagramType | string | null,
): LayoutResult {
  if (nodes.length === 0) return { nodes, edges };

  const type = diagramType ?? 'auto';

  try {
    switch (type) {
      case 'mindmap':
        return { nodes: applyRadialLayout(nodes, edges), edges };
      case 'erd':
        return { nodes: applyDagreLayout(nodes, edges, { rankdir: 'LR', ranksep: 120, nodesep: 80 }), edges };
      case 'sequence':
        return { nodes: applySequenceLayout(nodes, edges), edges };
      case 'orgchart':
        return { nodes: applyDagreLayout(nodes, edges, { rankdir: 'TB', ranksep: 100, nodesep: 60 }), edges };
      case 'flowchart':
      case 'process':
        return { nodes: applyDagreLayout(nodes, edges, { rankdir: 'TB', ranksep: 80, nodesep: 60 }), edges };
      case 'architecture':
      case 'wireframe':
        return { nodes: applyGridLayout(nodes, edges), edges };
      case 'timeline':
        return { nodes: applyDagreLayout(nodes, edges, { rankdir: 'LR', ranksep: 100, nodesep: 40 }), edges };
      default:
        return { nodes: applyDagreLayout(nodes, edges, { rankdir: 'TB', ranksep: 80, nodesep: 60 }), edges };
    }
  } catch (err) {
    // Ultimate fallback: grid layout preserves all nodes even if layout engine fails
    console.warn('[diagramLayout] Layout failed, using grid fallback:', err);
    return { nodes: applyGridLayout(nodes, edges), edges };
  }
}

// ─── Dagre Layout (tree / hierarchical) ──────────────────────────────────────

interface DagreOptions {
  rankdir: 'TB' | 'BT' | 'LR' | 'RL';
  ranksep: number;
  nodesep: number;
}

function applyDagreLayout(
  nodes: CanvasNode[],
  edges: CanvasEdge[],
  options: DagreOptions,
): CanvasNode[] {
  try {
    const g = new dagre.graphlib.Graph();
    g.setDefaultEdgeLabel(() => ({}));
    g.setGraph({
      rankdir: options.rankdir,
      ranksep: options.ranksep,
      nodesep: options.nodesep,
      marginx: 40,
      marginy: 40,
    });

    const nodeMap = new Map(nodes.map((n) => [n.id, n]));

    for (const node of nodes) {
      const w = node.width || node.measured?.width || getDefaultWidth(node);
      const h = node.height || node.measured?.height || getDefaultHeight(node);
      g.setNode(node.id, { width: w, height: h });
    }

    for (const edge of edges) {
      if (nodeMap.has(edge.source) && nodeMap.has(edge.target)) {
        g.setEdge(edge.source, edge.target);
      }
    }

    dagre.layout(g);

    return nodes.map((node) => {
      const dagreNode = g.node(node.id);
      if (!dagreNode) return node;
      // dagre positions are center-based; convert to top-left
      const w = node.width || node.measured?.width || getDefaultWidth(node);
      const h = node.height || node.measured?.height || getDefaultHeight(node);
      return {
        ...node,
        position: {
          x: dagreNode.x - w / 2,
          y: dagreNode.y - h / 2,
        },
      };
    });
  } catch (err) {
    // Dagre can fail on cyclic graphs or malformed input — fall back to grid
    console.warn('[diagramLayout] dagre.layout failed, falling back to grid:', err);
    return applyGridLayout(nodes, edges);
  }
}

// ─── Radial Layout (mindmap) ─────────────────────────────────────────────────

function applyRadialLayout(
  nodes: CanvasNode[],
  edges: CanvasEdge[],
): CanvasNode[] {
  if (nodes.length <= 1) return nodes;

  // Build adjacency + find root
  const children = new Map<string, string[]>();
  const hasParent = new Set<string>();

  for (const edge of edges) {
    const list = children.get(edge.source) || [];
    list.push(edge.target);
    children.set(edge.source, list);
    hasParent.add(edge.target);
  }

  const rootId = nodes.find((n) => !hasParent.has(n.id))?.id ?? nodes[0]?.id ?? 'root';

  // BFS to assign radial positions
  const positions = new Map<string, { x: number; y: number }>();
  positions.set(rootId, { x: 0, y: 0 });

  const queue: Array<{ id: string; depth: number; angleStart: number; angleEnd: number }> = [
    { id: rootId, depth: 0, angleStart: 0, angleEnd: 2 * Math.PI },
  ];

  const radiusStep = 220;

  while (queue.length > 0) {
    const { id, depth, angleStart, angleEnd } = queue.shift()!;
    const kids = children.get(id) || [];
    if (kids.length === 0) continue;

    const anglePerChild = (angleEnd - angleStart) / kids.length;
    const radius = (depth + 1) * radiusStep;

    kids.forEach((childId, i) => {
      const angle = angleStart + anglePerChild * (i + 0.5);
      positions.set(childId, {
        x: Math.cos(angle) * radius,
        y: Math.sin(angle) * radius,
      });
      queue.push({
        id: childId,
        depth: depth + 1,
        angleStart: angleStart + anglePerChild * i,
        angleEnd: angleStart + anglePerChild * (i + 1),
      });
    });
  }

  // Assign positions for any disconnected nodes (grid fallback)
  let gridIndex = 0;
  for (const node of nodes) {
    if (!positions.has(node.id)) {
      positions.set(node.id, {
        x: (gridIndex % 4) * 250,
        y: Math.floor(gridIndex / 4) * 150 + (nodes.length * radiusStep) / 2,
      });
      gridIndex++;
    }
  }

  return nodes.map((node) => {
    const pos = positions.get(node.id);
    return pos ? { ...node, position: pos } : node;
  });
}

// ─── Sequence Layout ────────────────────────────────────────────────────────

function applySequenceLayout(
  nodes: CanvasNode[],
  edges: CanvasEdge[],
): CanvasNode[] {
  const participantGap = 250;
  const messageGap = 100;
  const participantY = 0;
  const firstMessageY = 120;

  if (nodes.length === 0) return nodes;

  // 1. Identify participant nodes
  let participants = nodes.filter(
    (n) => n.type === 'sequence-participant' || n.data?.diagramRole === 'sequence-participant',
  );

  if (participants.length === 0) {
    // Heuristic: nodes that are edge sources but not targets are likely participants
    const targetIds = new Set(edges.map((e) => e.target));
    const sourceOnlyNodes = nodes.filter(
      (n) => !targetIds.has(n.id) || edges.some((e) => e.source === n.id),
    );
    if (sourceOnlyNodes.length > 0) {
      const minY = Math.min(...sourceOnlyNodes.map((n) => n.position.y));
      participants = sourceOnlyNodes.filter((n) => Math.abs(n.position.y - minY) < 50);
    }
  }

  if (participants.length === 0) {
    participants = [...nodes];
  }

  const participantIds = new Set(participants.map((n) => n.id));
  const messageNodes = nodes.filter((n) => !participantIds.has(n.id));

  // 2. Position participants: horizontal row
  const sortedParticipants = [...participants].sort(
    (a, b) => a.position.x - b.position.x,
  );

  const participantXMap = new Map<string, number>();
  const positioned = new Map<string, { x: number; y: number }>();

  sortedParticipants.forEach((node, i) => {
    const x = i * participantGap;
    participantXMap.set(node.id, x);
    positioned.set(node.id, { x, y: participantY });
  });

  // 3. Position message nodes by edge index order
  edges.forEach((edge, edgeIndex) => {
    const sourceX = participantXMap.get(edge.source);
    const targetX = participantXMap.get(edge.target);
    if (sourceX === undefined || targetX === undefined) return;

    const y = firstMessageY + edgeIndex * messageGap;

    // Find a message node labelled for this edge (edge.label) or fall back to next unpositioned
    const msgNode =
      messageNodes.find((n) => !positioned.has(n.id) && (n.data?.text === edge.data?.label || n.data?.label === edge.data?.label)) ??
      messageNodes.find((n) => !positioned.has(n.id));

    if (msgNode) {
      positioned.set(msgNode.id, {
        x: Math.min(sourceX, targetX) + Math.abs(targetX - sourceX) / 2 - (msgNode.width ?? 200) / 2,
        y,
      });
    }
  });

  // Position remaining unpositioned message nodes after all edges
  let trailingY = firstMessageY + edges.length * messageGap;
  for (const node of messageNodes) {
    if (!positioned.has(node.id)) {
      positioned.set(node.id, { x: 0, y: trailingY });
      trailingY += messageGap;
    }
  }

  // 4. Apply positions; set dynamic lifeline height on participant nodes
  const lifelineHeight = firstMessageY + edges.length * messageGap + 100;

  return nodes.map((node) => {
    const pos = positioned.get(node.id);
    if (!pos) return node;
    const isParticipant = participantIds.has(node.id);
    return {
      ...node,
      position: { x: pos.x, y: pos.y },
      ...(isParticipant ? { data: { ...node.data, lifelineHeight } } : {}),
    };
  });
}

// ─── Grid Layout (architecture, wireframe) ───────────────────────────────────

function applyGridLayout(
  nodes: CanvasNode[],
  _edges: CanvasEdge[],
): CanvasNode[] {
  const cols = Math.ceil(Math.sqrt(nodes.length));
  const cellW = 280;
  const cellH = 180;

  return nodes.map((node, i) => ({
    ...node,
    position: {
      x: (i % cols) * cellW,
      y: Math.floor(i / cols) * cellH,
    },
  }));
}

// ─── Temporary Streaming Position ────────────────────────────────────────────

/**
 * Return a temporary position for a node during SSE streaming,
 * before the final layout pass. Arranges nodes in a grid so they
 * don't pile up at (0,0) while arriving one by one.
 */
export function getTempStreamingPosition(
  nodeIndex: number,
  diagramType: DiagramType | string | null,
): { x: number; y: number } {
  const cols = 4;
  const gapX = 260;
  const gapY = 160;

  // Vertical diagram types → stack downward in a single column
  if (diagramType === 'sequence' || diagramType === 'orgchart') {
    return { x: 100, y: 100 + nodeIndex * gapY };
  }

  // Default → grid layout
  return {
    x: 100 + (nodeIndex % cols) * gapX,
    y: 100 + Math.floor(nodeIndex / cols) * gapY,
  };
}

// ─── Placement Offset ────────────────────────────────────────────────────────

/**
 * Compute offset to place layouted nodes without overlapping existing canvas content.
 */
export function computePlacementOffset(
  layoutedNodes: CanvasNode[],
  existingNodes: CanvasNode[],
  diagramType: DiagramType | string | null,
): { x: number; y: number } {
  if (existingNodes.length === 0) {
    if (layoutedNodes.length === 0) return { x: 0, y: 0 };
    const bounds = getBounds(layoutedNodes);
    const cx = (bounds.minX + bounds.maxX) / 2;
    const cy = (bounds.minY + bounds.maxY) / 2;
    return { x: 100 - cx, y: 100 - cy };
  }

  if (layoutedNodes.length === 0) return { x: 0, y: 0 };

  const existBounds = getBounds(existingNodes);
  const layoutBounds = getBounds(layoutedNodes);
  const gap = 250;
  const type = diagramType ?? 'auto';

  // TB 방향 다이어그램 (flowchart, sequence, orgchart, timeline은 LR이나 아래 배치가 자연스러움)
  // → 기존 캔버스 아래에 수평 정렬로 배치
  if (
    type === 'sequence' ||
    type === 'orgchart' ||
    type === 'flowchart' ||
    type === 'process'
  ) {
    const existCx = (existBounds.minX + existBounds.maxX) / 2;
    const layoutCx = (layoutBounds.minX + layoutBounds.maxX) / 2;
    return {
      x: existCx - layoutCx,
      y: existBounds.maxY + gap - layoutBounds.minY,
    };
  }

  // Default (mindmap, erd, architecture, timeline, auto, custom)
  // → 오른쪽에 수직 중앙 정렬로 배치
  const existCy = (existBounds.minY + existBounds.maxY) / 2;
  const layoutCy = (layoutBounds.minY + layoutBounds.maxY) / 2;
  return {
    x: existBounds.maxX + gap - layoutBounds.minX,
    y: existCy - layoutCy,
  };
}

/**
 * Alias for computePlacementOffset — used by aiStore for final placement after
 * all nodes have arrived and layout is complete.
 */
export { computePlacementOffset as computeFinalPlacementOffset };

// ─── Helpers ─────────────────────────────────────────────────────────────────

interface Bounds { minX: number; maxX: number; minY: number; maxY: number }

function getBounds(
  nodes: Array<{ position: { x: number; y: number }; width?: number; height?: number }>,
): Bounds {
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  for (const n of nodes) {
    const w = n.width || 200;
    const h = n.height || 60;
    if (n.position.x < minX) minX = n.position.x;
    if (n.position.y < minY) minY = n.position.y;
    if (n.position.x + w > maxX) maxX = n.position.x + w;
    if (n.position.y + h > maxY) maxY = n.position.y + h;
  }
  return { minX, minY, maxX, maxY };
}

function getDefaultWidth(node: CanvasNode): number {
  const type = node.type || node.data?.type || 'text';
  if (type.startsWith('erd') || type === 'markdown') return 240;
  if (type.startsWith('sequence')) return 160;
  if (type === 'sticky') return 180;
  if (type === 'group') return 300;
  return 200;
}

function getDefaultHeight(node: CanvasNode): number {
  const type = node.type || node.data?.type || 'text';
  if (type.startsWith('erd')) return 160;
  if (type === 'sticky') return 150;
  if (type === 'group') return 200;
  return 60;
}
