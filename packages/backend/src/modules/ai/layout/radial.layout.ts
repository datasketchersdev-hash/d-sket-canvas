/**
 * Radial Layout Algorithm
 *
 * Arranges nodes in a circular/radial pattern around a central node.
 * Ideal for org charts, concept maps, and radial mindmaps.
 */

import { Injectable } from '@nestjs/common';
import { CanvasNode, CanvasEdge } from '../../../entities';
import {
  BaseLayoutAlgorithm,
  LayoutConfig,
  LayoutResult,
  DEFAULT_LAYOUT_CONFIG,
  LayoutGraphNode,
} from './layout.interface';

/**
 * Radial-specific configuration
 */
interface RadialConfig extends LayoutConfig {
  /** Minimum radius increment per level (actual radius may be larger) */
  radiusIncrement?: number;

  /** Starting angle in radians */
  startAngle?: number;

  /** Angular spread in radians (default: 2*PI for full circle) */
  angularSpread?: number;

  /** Extra padding added to the auto-computed radius for each ring */
  ringPadding?: number;
}

/**
 * Default radial configuration
 */
const DEFAULT_RADIAL_CONFIG: Required<RadialConfig> = {
  ...DEFAULT_LAYOUT_CONFIG,
  radiusIncrement: 350,
  startAngle: -Math.PI / 2, // Start from top
  angularSpread: 2 * Math.PI, // Full circle
  ringPadding: 150,
};

/**
 * Radial Layout implementation
 *
 * Places the root node at the center and arranges children in concentric
 * circles (rings) around it.  The radius for each ring is computed from the
 * number of nodes on that ring so that nodes never overlap due to a radius
 * that is too small.
 *
 * Radius formula per ring:
 *   minRadius = (nodeCount × avgNodeWidth) / (2π) + ringPadding
 *   radius    = max(depth × radiusIncrement, minRadius)
 *
 * Angular allocation follows subtree leaf-count weights so that each
 * subtree gets a proportional slice of the circle.
 */
@Injectable()
export class RadialLayout extends BaseLayoutAlgorithm {
  readonly name = 'radial';
  readonly displayName = 'Radial Layout';
  readonly description = 'Circular arrangement around a central node, ideal for concept maps';

  /**
   * Apply radial layout to nodes.
   *
   * When `config.existingNodes` is provided (#1197 chunk-accumulation layout):
   *   - Existing nodes are included in the graph for topologically correct
   *     angular-slice allocation (so new nodes occupy the gaps between existing
   *     branches), but their positions are restored to the original values after
   *     layout computation.
   *   - Only positions of nodes NOT in existingNodes are changed.
   */
  apply(nodes: CanvasNode[], edges: CanvasEdge[], config?: LayoutConfig): LayoutResult {
    const startTime = Date.now();
    const finalConfig = { ...DEFAULT_RADIAL_CONFIG, ...config } as Required<RadialConfig>;

    // #1197: Build a frozen-position map for existing nodes before merging.
    const frozenById = new Map<string, { x: number; y: number }>();
    const existingNodes = config?.existingNodes ?? [];
    for (const en of existingNodes) {
      frozenById.set(en.id, { x: en.x, y: en.y });
    }

    // Merge existing + new nodes for topology-aware layout.
    // Dedup by id (new nodes take precedence if id collision).
    const existingIds = new Set(nodes.map(n => n.id));
    const mergedNodes = [...nodes, ...existingNodes.filter(en => !existingIds.has(en.id))];

    if (mergedNodes.length === 0) {
      return {
        nodes: [],
        edges: [],
        bounds: { minX: 0, minY: 0, maxX: 0, maxY: 0, width: 0, height: 0 },
        metadata: this.createMetadata(0, 0, startTime),
      };
    }

    // Build graph structure on the merged set
    const graph = this.buildGraph(mergedNodes, edges);

    // Collect nodes per depth ring for radius computation
    const nodesPerDepth = this.collectNodesPerDepth(graph.nodes);

    // Compute per-ring max node diagonal (used for radius calculation)
    // Using the max diagonal per ring is more accurate than global average width
    // because a single large node on a ring determines the minimum spacing needed.
    const maxDiagonalPerDepth = this.computeMaxDiagonalPerDepth(graph.nodes, mergedNodes);
    const avgNodeWidth =
      mergedNodes.reduce((sum, n) => sum + Math.max(n.width, n.height), 0) / mergedNodes.length;

    // Position nodes radially (computed over full merged set)
    const positionedNodes = this.positionNodesRadially(
      graph.nodes,
      graph.roots,
      nodesPerDepth,
      avgNodeWidth,
      maxDiagonalPerDepth,
      finalConfig,
    );

    // Apply centering if configured
    let layoutNodes = finalConfig.centerLayout
      ? this.centerNodes(positionedNodes)
      : positionedNodes;

    // #1197: Restore frozen positions for existing nodes, keep only the new ones.
    if (frozenById.size > 0) {
      layoutNodes = layoutNodes.map(n => {
        const frozen = frozenById.get(n.id);
        return frozen ? { ...n, x: frozen.x, y: frozen.y } : n;
      });
    }

    // Return only the originally-requested new nodes (not existing ones we
    // pulled in for topology). Callers only apply positions to additions.
    const newIds = new Set(nodes.map(n => n.id));
    const finalNodes =
      frozenById.size > 0 ? layoutNodes.filter(n => newIds.has(n.id)) : layoutNodes;

    // Update edge connection sides
    const finalEdges = this.updateEdgeSides(edges, finalNodes);

    return {
      nodes: finalNodes,
      edges: finalEdges,
      bounds: this.calculateBounds(finalNodes),
      metadata: this.createMetadata(nodes.length, edges.length, startTime),
    };
  }

  // ---------------------------------------------------------------------------
  // Private helpers
  // ---------------------------------------------------------------------------

  /**
   * Collect the list of node IDs at each depth level.
   */
  private collectNodesPerDepth(nodeMap: Map<string, LayoutGraphNode>): Map<number, string[]> {
    const byDepth = new Map<number, string[]>();
    nodeMap.forEach(gn => {
      const list = byDepth.get(gn.depth) ?? [];
      list.push(gn.id);
      byDepth.set(gn.depth, list);
    });
    return byDepth;
  }

  /**
   * Compute the max diagonal (max(width, height)) for each depth ring.
   * This drives radius calculation so that the largest node on a ring
   * determines the minimum spacing, not the global average.
   */
  private computeMaxDiagonalPerDepth(
    nodeMap: Map<string, LayoutGraphNode>,
    originalNodes: CanvasNode[],
  ): Map<number, number> {
    const nodeById = new Map(originalNodes.map(n => [n.id, n]));
    const result = new Map<number, number>();
    nodeMap.forEach(gn => {
      const orig = nodeById.get(gn.id);
      const diag = orig ? Math.sqrt(orig.width ** 2 + orig.height ** 2) : 200;
      const prev = result.get(gn.depth) ?? 0;
      result.set(gn.depth, Math.max(prev, diag));
    });
    return result;
  }

  /**
   * Compute the minimum ring radius for a given depth so that the nodes on
   * that ring do not overlap each other circumferentially.
   *
   * Uses per-ring max diagonal instead of global average for accuracy.
   * minRadius = (nodeCount × effectiveSize) / (2π) + ringPadding
   */
  private computeMinRadius(
    depth: number,
    nodesPerDepth: Map<number, string[]>,
    avgNodeWidth: number,
    maxDiagonalPerDepth: Map<number, number>,
    config: Required<RadialConfig>,
  ): number {
    const nodeCount = (nodesPerDepth.get(depth) ?? []).length;
    if (nodeCount === 0) return depth * config.radiusIncrement;

    // Use the larger of: per-ring max diagonal or global average
    const effectiveSize = Math.max(maxDiagonalPerDepth.get(depth) ?? avgNodeWidth, avgNodeWidth);
    const circumferentialMin = (nodeCount * effectiveSize) / (2 * Math.PI);
    return circumferentialMin + config.ringPadding;
  }

  /**
   * Compute the actual radius for a ring at the given depth.
   *
   * The result is the maximum of:
   *   - depth × radiusIncrement   (minimum fixed spacing between levels)
   *   - minRadius from circumferential packing
   */
  private computeRadius(
    depth: number,
    nodesPerDepth: Map<number, string[]>,
    avgNodeWidth: number,
    maxDiagonalPerDepth: Map<number, number>,
    config: Required<RadialConfig>,
  ): number {
    const fixedRadius = depth * config.radiusIncrement;
    const minRadius = this.computeMinRadius(
      depth,
      nodesPerDepth,
      avgNodeWidth,
      maxDiagonalPerDepth,
      config,
    );
    return Math.max(fixedRadius, minRadius);
  }

  /**
   * Position nodes using radial layout algorithm.
   */
  private positionNodesRadially(
    nodeMap: Map<string, LayoutGraphNode>,
    roots: string[],
    nodesPerDepth: Map<number, string[]>,
    avgNodeWidth: number,
    maxDiagonalPerDepth: Map<number, number>,
    config: Required<RadialConfig>,
  ): CanvasNode[] {
    const positioned: CanvasNode[] = [];

    // Compute angular weights (leaf-count based) for proportional allocation
    const angularWidths = new Map<string, number>();
    this.calculateAngularWidths(nodeMap, roots, angularWidths);

    if (roots.length === 1) {
      // -----------------------------------------------------------------------
      // Single root: place at origin, spread children around it
      // -----------------------------------------------------------------------
      const rootId = roots[0];
      if (!rootId) return positioned;

      const rootNode = nodeMap.get(rootId);

      if (rootNode) {
        positioned.push({
          ...rootNode.node,
          x: -rootNode.node.width / 2,
          y: -rootNode.node.height / 2,
        });

        this.positionChildrenRadially(
          rootNode,
          nodeMap,
          positioned,
          0,
          0,
          config.startAngle,
          config.angularSpread,
          1,
          angularWidths,
          nodesPerDepth,
          avgNodeWidth,
          maxDiagonalPerDepth,
          config,
        );
      }
    } else {
      // -----------------------------------------------------------------------
      // Multiple roots: arrange roots on the first ring, children beyond
      // -----------------------------------------------------------------------
      const totalAngularWidth = roots.reduce((sum, id) => sum + (angularWidths.get(id) ?? 1), 0);

      let currentAngle = config.startAngle;
      const rootRadius = this.computeRadius(
        1,
        nodesPerDepth,
        avgNodeWidth,
        maxDiagonalPerDepth,
        config,
      );

      for (const rootId of roots) {
        const rootNode = nodeMap.get(rootId);
        if (!rootNode) continue;

        const nodeAngularWidth = angularWidths.get(rootId) ?? 1;
        const angle =
          currentAngle + (nodeAngularWidth / totalAngularWidth) * config.angularSpread * 0.5;

        const cx = Math.cos(angle) * rootRadius;
        const cy = Math.sin(angle) * rootRadius;

        positioned.push({
          ...rootNode.node,
          x: cx - rootNode.node.width / 2,
          y: cy - rootNode.node.height / 2,
        });

        const childStartAngle =
          currentAngle + (nodeAngularWidth / totalAngularWidth) * config.angularSpread * 0.1;
        const childSpread = (nodeAngularWidth / totalAngularWidth) * config.angularSpread * 0.8;

        this.positionChildrenRadially(
          rootNode,
          nodeMap,
          positioned,
          cx,
          cy,
          childStartAngle,
          childSpread,
          2,
          angularWidths,
          nodesPerDepth,
          avgNodeWidth,
          maxDiagonalPerDepth,
          config,
        );

        currentAngle += (nodeAngularWidth / totalAngularWidth) * config.angularSpread;
      }
    }

    // Handle orphan nodes (not connected to any root)
    const positionedIds = new Set(positioned.map(n => n.id));
    const maxDepth = this.getMaxDepth(nodeMap);
    const orphanRadius = this.computeRadius(
      maxDepth + 1,
      nodesPerDepth,
      avgNodeWidth,
      maxDiagonalPerDepth,
      config,
    );
    let orphanAngle = 0;

    nodeMap.forEach(graphNode => {
      if (!positionedIds.has(graphNode.id)) {
        positioned.push({
          ...graphNode.node,
          x: Math.cos(orphanAngle) * orphanRadius - graphNode.node.width / 2,
          y: Math.sin(orphanAngle) * orphanRadius - graphNode.node.height / 2,
        });
        orphanAngle += Math.PI / 4;
      }
    });

    return positioned;
  }

  /**
   * Calculate angular weight for each subtree.
   *
   * A leaf node contributes weight 1; an internal node sums its children.
   * This gives each subtree a proportional slice of the angular space.
   */
  private calculateAngularWidths(
    nodeMap: Map<string, LayoutGraphNode>,
    nodeIds: string[],
    widths: Map<string, number>,
  ): void {
    for (const nodeId of nodeIds) {
      const node = nodeMap.get(nodeId);
      if (!node) continue;

      if (node.children.length === 0) {
        widths.set(nodeId, 1);
      } else {
        this.calculateAngularWidths(nodeMap, node.children, widths);

        let totalWidth = 0;
        for (const childId of node.children) {
          totalWidth += widths.get(childId) ?? 1;
        }
        widths.set(nodeId, Math.max(1, totalWidth));
      }
    }
  }

  /**
   * Recursively position children of a node in a radial fan.
   *
   * The radius for each depth is automatically computed so that nodes at that
   * ring do not overlap each other.  The angular slice assigned to each child
   * is proportional to its subtree's leaf count.
   *
   * @param parentNode     - Parent whose children are being placed
   * @param nodeMap        - Full graph node map
   * @param positioned     - Accumulator for positioned CanvasNodes
   * @param parentX        - Center X of parent node
   * @param parentY        - Center Y of parent node
   * @param startAngle     - Starting angle (radians) for this fan
   * @param angularSpread  - Total angular span (radians) for this fan
   * @param depth          - Current ring depth (1-based)
   * @param angularWidths  - Pre-computed subtree leaf-count weights
   * @param nodesPerDepth  - Nodes grouped by depth ring
   * @param avgNodeWidth   - Average node width across the diagram
   * @param config         - Radial layout configuration
   */
  private positionChildrenRadially(
    parentNode: LayoutGraphNode,
    nodeMap: Map<string, LayoutGraphNode>,
    positioned: CanvasNode[],
    parentX: number,
    parentY: number,
    startAngle: number,
    angularSpread: number,
    depth: number,
    angularWidths: Map<string, number>,
    nodesPerDepth: Map<number, string[]>,
    avgNodeWidth: number,
    maxDiagonalPerDepth: Map<number, number>,
    config: Required<RadialConfig>,
  ): void {
    if (parentNode.children.length === 0) return;

    // Radius for this depth ring, auto-adjusted for node count and size
    const radius = this.computeRadius(
      depth,
      nodesPerDepth,
      avgNodeWidth,
      maxDiagonalPerDepth,
      config,
    );

    const totalAngularWidth = parentNode.children.reduce(
      (sum, id) => sum + (angularWidths.get(id) ?? 1),
      0,
    );

    let currentAngle = startAngle;

    for (const childId of parentNode.children) {
      const childNode = nodeMap.get(childId);
      if (!childNode) continue;

      const nodeAngularWidth = angularWidths.get(childId) ?? 1;

      // Place the child at the midpoint of its allocated angular slice
      const angle = currentAngle + (nodeAngularWidth / totalAngularWidth) * angularSpread * 0.5;

      const cx = Math.cos(angle) * radius;
      const cy = Math.sin(angle) * radius;

      positioned.push({
        ...childNode.node,
        x: cx - childNode.node.width / 2,
        y: cy - childNode.node.height / 2,
      });

      // Allocate a slightly narrower slice to grandchildren to avoid crowding
      const childStartAngle =
        currentAngle + (nodeAngularWidth / totalAngularWidth) * angularSpread * 0.1;
      const childSpread = (nodeAngularWidth / totalAngularWidth) * angularSpread * 0.9;

      this.positionChildrenRadially(
        childNode,
        nodeMap,
        positioned,
        cx,
        cy,
        childStartAngle,
        childSpread,
        depth + 1,
        angularWidths,
        nodesPerDepth,
        avgNodeWidth,
        maxDiagonalPerDepth,
        config,
      );

      currentAngle += (nodeAngularWidth / totalAngularWidth) * angularSpread;
    }
  }

  /**
   * Get maximum depth in the graph.
   */
  private getMaxDepth(nodeMap: Map<string, LayoutGraphNode>): number {
    let maxDepth = 0;
    nodeMap.forEach(node => {
      maxDepth = Math.max(maxDepth, node.depth);
    });
    return maxDepth;
  }
}
