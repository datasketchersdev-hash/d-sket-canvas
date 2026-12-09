/**
 * Grid Layout Algorithm
 *
 * Arranges nodes in a structured grid pattern.
 * Ideal for architecture diagrams and structured visualizations.
 */

import { Injectable } from '@nestjs/common';
import { CanvasNode, CanvasEdge } from '../../../entities';
import {
  BaseLayoutAlgorithm,
  LayoutConfig,
  LayoutResult,
  DEFAULT_LAYOUT_CONFIG,
} from './layout.interface';

/**
 * Grid-specific configuration
 */
interface GridConfig extends LayoutConfig {
  /** Number of columns (auto-calculated if not specified) */
  columns?: number;

  /** Whether to sort nodes before layout */
  sortNodes?: boolean;

  /** Sort direction */
  sortDirection?: 'asc' | 'desc';

  /** Sort key (node property to sort by) */
  sortKey?: string;

  /** Alignment within cells */
  alignment?: 'start' | 'center' | 'end';
}

/**
 * Default grid configuration
 */
const DEFAULT_GRID_CONFIG: Required<GridConfig> = {
  ...DEFAULT_LAYOUT_CONFIG,
  columns: 0, // Auto-calculate
  sortNodes: false,
  sortDirection: 'asc',
  sortKey: 'id',
  alignment: 'center',
};

/**
 * Grid Layout implementation
 *
 * Places nodes in a regular grid pattern.
 * Supports configurable columns, sorting, and alignment.
 */
@Injectable()
export class GridLayout extends BaseLayoutAlgorithm {
  readonly name = 'grid';
  readonly displayName = 'Grid Layout';
  readonly description = 'Structured grid arrangement, ideal for architecture diagrams';

  /**
   * Apply grid layout to nodes
   */
  apply(nodes: CanvasNode[], edges: CanvasEdge[], config?: LayoutConfig): LayoutResult {
    const startTime = Date.now();
    const finalConfig = { ...DEFAULT_GRID_CONFIG, ...config } as Required<GridConfig>;

    if (nodes.length === 0) {
      return {
        nodes: [],
        edges: [],
        bounds: { minX: 0, minY: 0, maxX: 0, maxY: 0, width: 0, height: 0 },
        metadata: this.createMetadata(0, 0, startTime),
      };
    }

    // Sort nodes if configured
    let orderedNodes = [...nodes];
    if (finalConfig.sortNodes) {
      orderedNodes = this.sortNodes(orderedNodes, finalConfig);
    }

    // Calculate grid dimensions
    const columns =
      finalConfig.columns > 0 ? finalConfig.columns : Math.ceil(Math.sqrt(nodes.length));
    const _rows = Math.ceil(nodes.length / columns);

    // Calculate cell dimensions
    const maxWidth = Math.max(...nodes.map(n => n.width));
    const maxHeight = Math.max(...nodes.map(n => n.height));
    const cellWidth = maxWidth + finalConfig.horizontalSpacing;
    const cellHeight = maxHeight + finalConfig.verticalSpacing;

    // Position nodes in grid
    const positionedNodes = orderedNodes.map((node, index) => {
      const col = index % columns;
      const row = Math.floor(index / columns);

      // Calculate base position for cell
      const cellX = col * cellWidth + finalConfig.padding;
      const cellY = row * cellHeight + finalConfig.padding;

      // Apply alignment within cell
      let x = cellX;
      let y = cellY;

      switch (finalConfig.alignment) {
        case 'center':
          x = cellX + (cellWidth - finalConfig.horizontalSpacing - node.width) / 2;
          y = cellY + (cellHeight - finalConfig.verticalSpacing - node.height) / 2;
          break;
        case 'end':
          x = cellX + cellWidth - finalConfig.horizontalSpacing - node.width;
          y = cellY + cellHeight - finalConfig.verticalSpacing - node.height;
          break;
        case 'start':
        default:
          // Position already at start
          break;
      }

      return {
        ...node,
        x,
        y,
      };
    });

    // Apply centering if configured
    const finalNodes = finalConfig.centerLayout
      ? this.centerNodes(positionedNodes)
      : positionedNodes;

    // Update edge connection sides
    const finalEdges = this.updateEdgeSides(edges, finalNodes);

    return {
      nodes: finalNodes,
      edges: finalEdges,
      bounds: this.calculateBounds(finalNodes),
      metadata: this.createMetadata(nodes.length, edges.length, startTime),
    };
  }

  /**
   * Sort nodes based on configuration
   */
  private sortNodes(nodes: CanvasNode[], config: Required<GridConfig>): CanvasNode[] {
    return [...nodes].sort((a, b) => {
      let valueA: string | number = '';
      let valueB: string | number = '';

      switch (config.sortKey) {
        case 'id':
          valueA = a.id;
          valueB = b.id;
          break;
        case 'text':
          valueA = a.text || '';
          valueB = b.text || '';
          break;
        case 'type':
          valueA = a.type;
          valueB = b.type;
          break;
        case 'color':
          valueA = a.color || '';
          valueB = b.color || '';
          break;
        case 'width':
          valueA = a.width;
          valueB = b.width;
          break;
        case 'height':
          valueA = a.height;
          valueB = b.height;
          break;
        default:
          valueA = a.id;
          valueB = b.id;
      }

      let comparison = 0;
      if (typeof valueA === 'string' && typeof valueB === 'string') {
        comparison = valueA.localeCompare(valueB);
      } else {
        comparison = (valueA as number) - (valueB as number);
      }

      return config.sortDirection === 'desc' ? -comparison : comparison;
    });
  }
}

/**
 * Layered Grid Layout
 *
 * Extension of grid layout that groups nodes into layers
 * based on their connections (for architecture diagrams).
 */
@Injectable()
export class LayeredGridLayout extends BaseLayoutAlgorithm {
  readonly name = 'layered-grid';
  readonly displayName = 'Layered Grid Layout';
  readonly description =
    'Grid layout with layering based on connections, ideal for system architecture';

  /**
   * Apply layered grid layout to nodes
   */
  apply(nodes: CanvasNode[], edges: CanvasEdge[], config?: LayoutConfig): LayoutResult {
    const startTime = Date.now();
    const finalConfig = { ...DEFAULT_GRID_CONFIG, ...config } as Required<GridConfig>;

    if (nodes.length === 0) {
      return {
        nodes: [],
        edges: [],
        bounds: { minX: 0, minY: 0, maxX: 0, maxY: 0, width: 0, height: 0 },
        metadata: this.createMetadata(0, 0, startTime),
      };
    }

    // Build graph and calculate layers
    const graph = this.buildGraph(nodes, edges);
    const layers = this.assignLayers(graph.nodes, graph.roots);

    // Calculate dimensions
    const maxWidth = Math.max(...nodes.map(n => n.width));
    const maxHeight = Math.max(...nodes.map(n => n.height));
    const cellWidth = maxWidth + finalConfig.horizontalSpacing;
    const cellHeight = maxHeight + finalConfig.verticalSpacing;

    // Position nodes by layer
    const positionedNodes: CanvasNode[] = [];
    let currentY = finalConfig.padding;

    // Sort layers by depth
    const sortedLayers = Array.from(layers.entries()).sort((a, b) => a[0] - b[0]);

    for (const [_depth, layerNodeIds] of sortedLayers) {
      const layerNodes = layerNodeIds
        .map(id => graph.nodes.get(id)?.node)
        .filter((n): n is CanvasNode => n !== undefined);

      // Center the layer
      const layerWidth = layerNodes.length * cellWidth;
      let currentX = -layerWidth / 2 + finalConfig.padding;

      for (const node of layerNodes) {
        positionedNodes.push({
          ...node,
          x: currentX + (cellWidth - finalConfig.horizontalSpacing - node.width) / 2,
          y: currentY + (cellHeight - finalConfig.verticalSpacing - node.height) / 2,
        });

        currentX += cellWidth;
      }

      currentY += cellHeight;
    }

    // Handle any nodes not in layers
    const positionedIds = new Set(positionedNodes.map(n => n.id));
    const orphanNodes = nodes.filter(n => !positionedIds.has(n.id));

    let orphanX = finalConfig.padding;
    for (const node of orphanNodes) {
      positionedNodes.push({
        ...node,
        x: orphanX,
        y: currentY,
      });
      orphanX += cellWidth;
    }

    // Apply centering if configured
    const finalNodes = finalConfig.centerLayout
      ? this.centerNodes(positionedNodes)
      : positionedNodes;

    // Update edge connection sides
    const finalEdges = this.updateEdgeSides(edges, finalNodes);

    return {
      nodes: finalNodes,
      edges: finalEdges,
      bounds: this.calculateBounds(finalNodes),
      metadata: this.createMetadata(nodes.length, edges.length, startTime),
    };
  }

  /**
   * Assign nodes to layers based on graph structure
   */
  private assignLayers(
    nodeMap: Map<string, { id: string; depth: number }>,
    _roots: string[],
  ): Map<number, string[]> {
    const layers = new Map<number, string[]>();

    nodeMap.forEach(node => {
      const layerNodes = layers.get(node.depth) || [];
      layerNodes.push(node.id);
      layers.set(node.depth, layerNodes);
    });

    return layers;
  }
}
