/**
 * Layout Service
 *
 * Coordinates layout algorithms and provides a unified interface
 * for applying layouts to canvas elements.
 */

import { Injectable, Logger } from '@nestjs/common';
import { CanvasNode, CanvasEdge } from '../../../entities';
import { LayoutAlgorithm, LayoutConfig, LayoutResult, LayoutDirection } from './layout.interface';
import { TreeLayout } from './tree.layout';
import { RadialLayout } from './radial.layout';
import { ForceDirectedLayout } from './force-directed.layout';
import { GridLayout, LayeredGridLayout } from './grid.layout';
import { SequenceLayout } from './sequence.layout';
import { DiagramType } from '../providers';

/**
 * Available layout algorithm names
 */
export type LayoutAlgorithmName =
  | 'tree'
  | 'radial'
  | 'force-directed'
  | 'grid'
  | 'layered-grid'
  | 'sequence'
  | 'auto';

/**
 * Layout service for managing and applying layout algorithms
 */
@Injectable()
export class LayoutService {
  private readonly logger = new Logger(LayoutService.name);
  private readonly algorithms: Map<string, LayoutAlgorithm>;

  constructor(
    private readonly treeLayout: TreeLayout,
    private readonly radialLayout: RadialLayout,
    private readonly forceDirectedLayout: ForceDirectedLayout,
    private readonly gridLayout: GridLayout,
    private readonly layeredGridLayout: LayeredGridLayout,
    private readonly sequenceLayout: SequenceLayout,
  ) {
    // Register all available algorithms
    this.algorithms = new Map<string, LayoutAlgorithm>();
    this.algorithms.set('tree', this.treeLayout);
    this.algorithms.set('radial', this.radialLayout);
    this.algorithms.set('force-directed', this.forceDirectedLayout);
    this.algorithms.set('grid', this.gridLayout);
    this.algorithms.set('layered-grid', this.layeredGridLayout);
    this.algorithms.set('sequence', this.sequenceLayout);

    this.logger.log(`Layout service initialized with ${this.algorithms.size} algorithms`);
  }

  /**
   * Get all available layout algorithms
   */
  getAvailableAlgorithms(): Array<{
    name: string;
    displayName: string;
    description: string;
  }> {
    return Array.from(this.algorithms.values()).map(alg => ({
      name: alg.name,
      displayName: alg.displayName,
      description: alg.description,
    }));
  }

  /**
   * Get a specific layout algorithm by name
   */
  getAlgorithm(name: string): LayoutAlgorithm | undefined {
    return this.algorithms.get(name);
  }

  /**
   * Apply a layout algorithm to nodes and edges
   *
   * @param nodes - Canvas nodes to position
   * @param edges - Canvas edges for relationship information
   * @param algorithmName - Name of the algorithm to use (or 'auto')
   * @param config - Layout configuration options
   * @returns Layout result with repositioned nodes
   */
  applyLayout(
    nodes: CanvasNode[],
    edges: CanvasEdge[],
    algorithmName: LayoutAlgorithmName = 'auto',
    config?: LayoutConfig,
  ): LayoutResult {
    // Determine the algorithm to use
    const effectiveAlgorithm =
      algorithmName === 'auto' ? this.selectBestAlgorithm(nodes, edges) : algorithmName;

    const algorithm = this.algorithms.get(effectiveAlgorithm);

    if (!algorithm) {
      this.logger.warn(`Unknown layout algorithm: ${effectiveAlgorithm}, falling back to tree`);
      return this.treeLayout.apply(nodes, edges, config);
    }

    this.logger.debug(`Applying ${algorithm.displayName} layout to ${nodes.length} nodes`);

    const result = algorithm.apply(nodes, edges, config);

    // Post-process: resolve any remaining node overlaps
    return this.resolveOverlaps(result);
  }

  /**
   * Apply layout based on diagram type
   *
   * @param nodes - Canvas nodes to position
   * @param edges - Canvas edges for relationship information
   * @param diagramType - Type of diagram being created
   * @param config - Layout configuration options
   * @returns Layout result with repositioned nodes
   */
  applyLayoutForDiagramType(
    nodes: CanvasNode[],
    edges: CanvasEdge[],
    diagramType: DiagramType,
    config?: LayoutConfig,
  ): LayoutResult {
    const algorithmName = this.getAlgorithmForDiagramType(diagramType);
    const diagramConfig = this.getConfigForDiagramType(diagramType, config);

    return this.applyLayout(nodes, edges, algorithmName, diagramConfig);
  }

  /**
   * Select the best algorithm based on graph characteristics
   */
  private selectBestAlgorithm(nodes: CanvasNode[], edges: CanvasEdge[]): LayoutAlgorithmName {
    if (nodes.length === 0) {
      return 'tree';
    }

    // Calculate graph metrics
    const nodeCount = nodes.length;
    const edgeCount = edges.length;
    const density = nodeCount > 1 ? edgeCount / (nodeCount * (nodeCount - 1)) : 0;

    // Find root nodes (nodes with no incoming edges)
    const targetNodes = new Set(edges.map(e => e.toNode));
    const rootNodes = nodes.filter(n => !targetNodes.has(n.id));
    const rootCount = rootNodes.length;

    // Decision logic
    if (rootCount === 1 && density < 0.2) {
      // Single root with sparse connections - tree or radial
      return nodeCount > 20 ? 'tree' : 'radial';
    }

    if (density > 0.3) {
      // Dense graph - force-directed
      return 'force-directed';
    }

    if (rootCount > nodeCount / 2) {
      // Many disconnected nodes - grid
      return 'grid';
    }

    // Default to tree for hierarchical structures
    return 'tree';
  }

  /**
   * Get the recommended algorithm for a diagram type
   */
  private getAlgorithmForDiagramType(diagramType: DiagramType): LayoutAlgorithmName {
    const mapping: Record<DiagramType, LayoutAlgorithmName> = {
      [DiagramType.MINDMAP]: 'radial',
      [DiagramType.FLOWCHART]: 'tree',
      [DiagramType.ARCHITECTURE]: 'layered-grid',
      [DiagramType.TIMELINE]: 'grid',
      [DiagramType.ORGCHART]: 'tree',
      [DiagramType.SEQUENCE]: 'sequence',
      [DiagramType.ERD]: 'force-directed',
      [DiagramType.WIREFRAME]: 'grid',
      [DiagramType.PROCESS]: 'layered-grid',
      [DiagramType.CUSTOM]: 'auto',
      [DiagramType.AUTO]: 'tree',
    };

    return mapping[diagramType] || 'tree';
  }

  /**
   * Get optimized configuration for a diagram type
   */
  private getConfigForDiagramType(
    diagramType: DiagramType,
    baseConfig?: LayoutConfig,
  ): LayoutConfig {
    const configs: Record<DiagramType, Partial<LayoutConfig>> = {
      [DiagramType.MINDMAP]: {
        centerLayout: true,
        horizontalSpacing: 260,
        verticalSpacing: 180,
        // Radial-specific overrides (passed through to RadialLayout)
        radiusIncrement: 300,
        ringPadding: 100,
      } as Partial<LayoutConfig>,
      [DiagramType.FLOWCHART]: {
        direction: LayoutDirection.TB,
        horizontalSpacing: 100,
        verticalSpacing: 150,
        centerLayout: true,
      },
      [DiagramType.ARCHITECTURE]: {
        direction: LayoutDirection.TB,
        horizontalSpacing: 200,
        verticalSpacing: 180,
        centerLayout: true,
      },
      [DiagramType.TIMELINE]: {
        direction: LayoutDirection.LR,
        horizontalSpacing: 250,
        verticalSpacing: 100,
        centerLayout: false,
      },
      [DiagramType.ORGCHART]: {
        direction: LayoutDirection.TB,
        horizontalSpacing: 150,
        verticalSpacing: 200,
        centerLayout: true,
      },
      [DiagramType.SEQUENCE]: {
        direction: LayoutDirection.TB,
        horizontalSpacing: 300,
        verticalSpacing: 80,
        centerLayout: false,
      },
      [DiagramType.ERD]: {
        horizontalSpacing: 300,
        verticalSpacing: 250,
        centerLayout: true,
      },
      [DiagramType.WIREFRAME]: {
        direction: LayoutDirection.TB,
        horizontalSpacing: 40,
        verticalSpacing: 30,
        centerLayout: false,
      },
      [DiagramType.PROCESS]: {
        direction: LayoutDirection.LR,
        horizontalSpacing: 200,
        verticalSpacing: 300,
        centerLayout: false,
      },
      [DiagramType.CUSTOM]: {
        horizontalSpacing: 200,
        verticalSpacing: 150,
        centerLayout: true,
      },
      [DiagramType.AUTO]: {
        horizontalSpacing: 200,
        verticalSpacing: 150,
        centerLayout: true,
      },
    };

    return {
      ...configs[diagramType],
      ...baseConfig,
    };
  }

  /**
   * Resolve node overlaps by iteratively pushing overlapping nodes apart.
   *
   * After any layout algorithm runs there may still be pairs of nodes whose
   * bounding boxes intersect.  This method detects all such pairs and pushes
   * them apart along the axis of least overlap (or the vector between their
   * centers when the overlap is equal in both axes).  The process repeats for
   * up to MAX_OVERLAP_ITERATIONS passes or until no overlaps remain.
   *
   * @param result - Layout result from any algorithm
   * @returns A new LayoutResult with non-overlapping node positions
   */
  resolveOverlaps(result: LayoutResult): LayoutResult {
    const MAX_OVERLAP_ITERATIONS = 25;

    if (result.nodes.length < 2) return result;

    // Work on mutable copies
    const nodes = result.nodes.map(n => ({ ...n }));

    for (let iteration = 0; iteration < MAX_OVERLAP_ITERATIONS; iteration++) {
      let anyOverlap = false;

      for (let i = 0; i < nodes.length; i++) {
        for (let j = i + 1; j < nodes.length; j++) {
          const a = nodes[i];
          const b = nodes[j];
          if (!a || !b) continue;

          // Overlap on each axis (positive = overlap, negative = gap)
          const overlapX = Math.min(a.x + a.width, b.x + b.width) - Math.max(a.x, b.x);
          const overlapY = Math.min(a.y + a.height, b.y + b.height) - Math.max(a.y, b.y);

          // Bounding boxes intersect only when both axes overlap
          if (overlapX <= 0 || overlapY <= 0) continue;

          anyOverlap = true;

          // Push apart along the axis with the smaller overlap (cheaper move)
          // plus a 20px margin for comfortable visual spacing
          if (overlapX <= overlapY) {
            // Separate horizontally
            const half = overlapX / 2 + 20;
            const aCenterX = a.x + a.width / 2;
            const bCenterX = b.x + b.width / 2;

            if (aCenterX <= bCenterX) {
              a.x -= half;
              b.x += half;
            } else {
              a.x += half;
              b.x -= half;
            }
          } else {
            // Separate vertically
            const half = overlapY / 2 + 20;
            const aCenterY = a.y + a.height / 2;
            const bCenterY = b.y + b.height / 2;

            if (aCenterY <= bCenterY) {
              a.y -= half;
              b.y += half;
            } else {
              a.y += half;
              b.y -= half;
            }
          }
        }
      }

      // Early exit when no overlap was found in this pass
      if (!anyOverlap) break;
    }

    return {
      ...result,
      nodes,
      bounds: this.calculateBoundsFromNodes(nodes),
    };
  }

  /**
   * Compute the bounding box of a set of nodes.
   */
  private calculateBoundsFromNodes(
    nodes: { x: number; y: number; width: number; height: number }[],
  ): { minX: number; minY: number; maxX: number; maxY: number; width: number; height: number } {
    if (nodes.length === 0) {
      return { minX: 0, minY: 0, maxX: 0, maxY: 0, width: 0, height: 0 };
    }

    let minX = Infinity,
      minY = Infinity,
      maxX = -Infinity,
      maxY = -Infinity;

    for (const n of nodes) {
      minX = Math.min(minX, n.x);
      minY = Math.min(minY, n.y);
      maxX = Math.max(maxX, n.x + n.width);
      maxY = Math.max(maxY, n.y + n.height);
    }

    return { minX, minY, maxX, maxY, width: maxX - minX, height: maxY - minY };
  }

  /**
   * Optimize node positions to reduce edge crossings
   * (Post-processing step for any layout)
   */
  optimizeEdgeCrossings(result: LayoutResult): LayoutResult {
    // Simple optimization: swap siblings if it reduces crossings
    // This is a simplified implementation; full crossing minimization
    // would require more sophisticated algorithms (e.g., barycenter method)

    const { nodes, edges } = result;
    let improved = true;
    let iterations = 0;
    const maxIterations = 10;

    const nodesCopy = nodes.map(n => ({ ...n }));

    while (improved && iterations < maxIterations) {
      improved = false;
      iterations++;

      // Try swapping adjacent nodes
      for (let i = 0; i < nodesCopy.length - 1; i++) {
        const currentNode = nodesCopy[i];
        const nextNode = nodesCopy[i + 1];
        if (!currentNode || !nextNode) continue;

        const crossingsBefore = this.countEdgeCrossings(nodesCopy, edges);

        // Swap positions
        const tempX = currentNode.x;
        const tempY = currentNode.y;
        currentNode.x = nextNode.x;
        currentNode.y = nextNode.y;
        nextNode.x = tempX;
        nextNode.y = tempY;

        const crossingsAfter = this.countEdgeCrossings(nodesCopy, edges);

        if (crossingsAfter >= crossingsBefore) {
          // Revert swap
          nextNode.x = currentNode.x;
          nextNode.y = currentNode.y;
          currentNode.x = tempX;
          currentNode.y = tempY;
        } else {
          improved = true;
        }
      }
    }

    return {
      ...result,
      nodes: nodesCopy,
      metadata: {
        ...result.metadata,
        iterations: (result.metadata.iterations || 0) + iterations,
      },
    };
  }

  /**
   * Count edge crossings in the current layout
   */
  private countEdgeCrossings(nodes: CanvasNode[], edges: CanvasEdge[]): number {
    const nodeMap = new Map(nodes.map(n => [n.id, n]));
    let crossings = 0;

    for (let i = 0; i < edges.length; i++) {
      for (let j = i + 1; j < edges.length; j++) {
        const edge1 = edges[i];
        const edge2 = edges[j];
        if (!edge1 || !edge2) continue;

        const a = nodeMap.get(edge1.fromNode);
        const b = nodeMap.get(edge1.toNode);
        const c = nodeMap.get(edge2.fromNode);
        const d = nodeMap.get(edge2.toNode);

        if (a && b && c && d) {
          if (
            this.edgesIntersect(
              a.x + a.width / 2,
              a.y + a.height / 2,
              b.x + b.width / 2,
              b.y + b.height / 2,
              c.x + c.width / 2,
              c.y + c.height / 2,
              d.x + d.width / 2,
              d.y + d.height / 2,
            )
          ) {
            crossings++;
          }
        }
      }
    }

    return crossings;
  }

  /**
   * Check if two line segments intersect
   */
  private edgesIntersect(
    x1: number,
    y1: number,
    x2: number,
    y2: number,
    x3: number,
    y3: number,
    x4: number,
    y4: number,
  ): boolean {
    const ccw = (
      ax: number,
      ay: number,
      bx: number,
      by: number,
      cx: number,
      cy: number,
    ): boolean => {
      return (cy - ay) * (bx - ax) > (by - ay) * (cx - ax);
    };

    return (
      ccw(x1, y1, x3, y3, x4, y4) !== ccw(x2, y2, x3, y3, x4, y4) &&
      ccw(x1, y1, x2, y2, x3, y3) !== ccw(x1, y1, x2, y2, x4, y4)
    );
  }
}
