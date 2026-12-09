/**
 * Layout Algorithm Interface
 *
 * Defines the interface for layout algorithms that position
 * canvas nodes in organized patterns.
 */

import { CanvasNode, CanvasEdge } from '../../../entities';

/** Choose facing ports from the final node centers. */
export function facingSides(from: CanvasNode, to: CanvasNode): Pick<CanvasEdge, 'fromSide' | 'toSide'> {
  const dx = (to.x + to.width / 2) - (from.x + from.width / 2);
  const dy = (to.y + to.height / 2) - (from.y + from.height / 2);
  if (Math.abs(dx) > Math.abs(dy)) {
    return dx > 0 ? { fromSide: 'right', toSide: 'left' } : { fromSide: 'left', toSide: 'right' };
  }
  return dy > 0 ? { fromSide: 'bottom', toSide: 'top' } : { fromSide: 'top', toSide: 'bottom' };
}


/**
 * Layout direction options
 */
export enum LayoutDirection {
  /** Top to bottom */
  TB = 'TB',
  /** Bottom to top */
  BT = 'BT',
  /** Left to right */
  LR = 'LR',
  /** Right to left */
  RL = 'RL',
}

/**
 * Layout algorithm configuration
 */
export interface LayoutConfig {
  /** Direction of the layout flow */
  direction?: LayoutDirection;

  /** Horizontal spacing between nodes */
  horizontalSpacing?: number;

  /** Vertical spacing between nodes */
  verticalSpacing?: number;

  /** Padding around the entire layout */
  padding?: number;

  /** Center the layout around origin */
  centerLayout?: boolean;

  /** Maximum iterations for force-directed layouts */
  maxIterations?: number;

  /** Animation duration in ms (for client-side animation) */
  animationDuration?: number;

  /**
   * Existing canvas nodes whose positions must NOT be changed (#1197).
   * When provided, layout algorithms should position only the new nodes
   * while keeping existing node coordinates frozen.
   * Only used by RadialLayout (mindmap mode).
   */
  existingNodes?: CanvasNode[];
}

/**
 * Default layout configuration
 */
export const DEFAULT_LAYOUT_CONFIG: Required<LayoutConfig> = {
  direction: LayoutDirection.TB,
  horizontalSpacing: 200,
  verticalSpacing: 150,
  padding: 50,
  centerLayout: true,
  maxIterations: 100,
  animationDuration: 300,
  existingNodes: [],
};

/**
 * Result of a layout operation
 */
export interface LayoutResult {
  /** Repositioned nodes */
  nodes: CanvasNode[];

  /** Original edges (may have updated sides) */
  edges: CanvasEdge[];

  /** Bounding box of the layout */
  bounds: LayoutBounds;

  /** Metadata about the layout operation */
  metadata: LayoutMetadata;
}

/**
 * Bounding box of the layout
 */
export interface LayoutBounds {
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
  width: number;
  height: number;
}

/**
 * Metadata about the layout operation
 */
export interface LayoutMetadata {
  /** Name of the algorithm used */
  algorithm: string;

  /** Time taken to compute layout in ms */
  computeTimeMs: number;

  /** Number of nodes processed */
  nodeCount: number;

  /** Number of edges processed */
  edgeCount: number;

  /** Number of iterations (for iterative algorithms) */
  iterations?: number | undefined;
}

/**
 * Graph structure for layout algorithms
 */
export interface LayoutGraph {
  nodes: Map<string, LayoutGraphNode>;
  edges: LayoutGraphEdge[];
  roots: string[];
}

/**
 * Node in the layout graph
 */
export interface LayoutGraphNode {
  id: string;
  node: CanvasNode;
  children: string[];
  parent: string | null;
  depth: number;
  index: number;
}

/**
 * Edge in the layout graph
 */
export interface LayoutGraphEdge {
  id: string;
  from: string;
  to: string;
  edge: CanvasEdge;
}

/**
 * Layout Algorithm interface
 *
 * All layout algorithms must implement this interface.
 */
export interface LayoutAlgorithm {
  /** Unique name of the algorithm */
  readonly name: string;

  /** Human-readable display name */
  readonly displayName: string;

  /** Description of when to use this layout */
  readonly description: string;

  /**
   * Apply the layout algorithm to nodes and edges
   *
   * @param nodes - Canvas nodes to position
   * @param edges - Canvas edges for relationship information
   * @param config - Layout configuration options
   * @returns Layout result with repositioned nodes
   */
  apply(nodes: CanvasNode[], edges: CanvasEdge[], config?: LayoutConfig): LayoutResult;
}

/**
 * Abstract base class for layout algorithms
 * Provides common utility methods
 */
export abstract class BaseLayoutAlgorithm implements LayoutAlgorithm {
  abstract readonly name: string;
  abstract readonly displayName: string;
  abstract readonly description: string;

  abstract apply(nodes: CanvasNode[], edges: CanvasEdge[], config?: LayoutConfig): LayoutResult;

  /**
   * Build a graph structure from nodes and edges
   */
  protected buildGraph(nodes: CanvasNode[], edges: CanvasEdge[]): LayoutGraph {
    const nodeMap = new Map<string, LayoutGraphNode>();
    const graphEdges: LayoutGraphEdge[] = [];
    const childrenMap = new Map<string, Set<string>>();
    const parentMap = new Map<string, string>();

    // Initialize nodes
    nodes.forEach((node, index) => {
      nodeMap.set(node.id, {
        id: node.id,
        node,
        children: [],
        parent: null,
        depth: 0,
        index,
      });
      childrenMap.set(node.id, new Set());
    });

    // Process edges to build parent-child relationships
    edges.forEach(edge => {
      if (nodeMap.has(edge.fromNode) && nodeMap.has(edge.toNode)) {
        graphEdges.push({
          id: edge.id,
          from: edge.fromNode,
          to: edge.toNode,
          edge,
        });

        // Build parent-child relationship
        childrenMap.get(edge.fromNode)?.add(edge.toNode);
        if (!parentMap.has(edge.toNode)) {
          parentMap.set(edge.toNode, edge.fromNode);
        }
      }
    });

    // Set children and parents on nodes
    nodeMap.forEach((graphNode, id) => {
      graphNode.children = Array.from(childrenMap.get(id) || []);
      graphNode.parent = parentMap.get(id) || null;
    });

    // Find root nodes (nodes with no parent)
    const roots: string[] = [];
    nodeMap.forEach((graphNode, id) => {
      if (!parentMap.has(id)) {
        roots.push(id);
      }
    });

    // Calculate depths using BFS
    this.calculateDepths(nodeMap, roots);

    return { nodes: nodeMap, edges: graphEdges, roots };
  }

  /**
   * Calculate node depths using BFS
   */
  protected calculateDepths(nodes: Map<string, LayoutGraphNode>, roots: string[]): void {
    const visited = new Set<string>();
    const queue: { id: string; depth: number }[] = roots.map(id => ({
      id,
      depth: 0,
    }));

    while (queue.length > 0) {
      const { id, depth } = queue.shift()!;

      if (visited.has(id)) continue;
      visited.add(id);

      const node = nodes.get(id);
      if (node) {
        node.depth = depth;

        for (const childId of node.children) {
          if (!visited.has(childId)) {
            queue.push({ id: childId, depth: depth + 1 });
          }
        }
      }
    }
  }

  /**
   * Calculate bounding box of nodes
   */
  protected calculateBounds(nodes: CanvasNode[]): LayoutBounds {
    if (nodes.length === 0) {
      return { minX: 0, minY: 0, maxX: 0, maxY: 0, width: 0, height: 0 };
    }

    let minX = Infinity;
    let minY = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;

    for (const node of nodes) {
      minX = Math.min(minX, node.x);
      minY = Math.min(minY, node.y);
      maxX = Math.max(maxX, node.x + node.width);
      maxY = Math.max(maxY, node.y + node.height);
    }

    return {
      minX,
      minY,
      maxX,
      maxY,
      width: maxX - minX,
      height: maxY - minY,
    };
  }

  /**
   * Center the layout around the origin
   */
  protected centerNodes(nodes: CanvasNode[]): CanvasNode[] {
    const bounds = this.calculateBounds(nodes);
    const centerX = (bounds.minX + bounds.maxX) / 2;
    const centerY = (bounds.minY + bounds.maxY) / 2;

    return nodes.map(node => ({
      ...node,
      x: node.x - centerX,
      y: node.y - centerY,
    }));
  }

  /**
   * Update edge sides based on node positions
   */
  protected updateEdgeSides(edges: CanvasEdge[], nodes: CanvasNode[]): CanvasEdge[] {
    const nodeMap = new Map(nodes.map(n => [n.id, n]));

    return edges.map(edge => {
      const fromNode = nodeMap.get(edge.fromNode);
      const toNode = nodeMap.get(edge.toNode);

      if (!fromNode || !toNode) return edge;

      return { ...edge, ...facingSides(fromNode, toNode) };
    });
  }

  /**
   * Create metadata for layout result
   */
  protected createMetadata(
    nodeCount: number,
    edgeCount: number,
    startTime: number,
    iterations?: number,
  ): LayoutMetadata {
    return {
      algorithm: this.name,
      computeTimeMs: Date.now() - startTime,
      nodeCount,
      edgeCount,
      iterations,
    };
  }
}
