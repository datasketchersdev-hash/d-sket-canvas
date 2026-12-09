/**
 * Tree Layout Algorithm
 *
 * Arranges nodes in a hierarchical tree structure.
 * Ideal for mindmaps, org charts, and hierarchical data.
 */

import { Injectable } from '@nestjs/common';
import { CanvasNode, CanvasEdge } from '../../../entities';
import {
  BaseLayoutAlgorithm,
  LayoutConfig,
  LayoutResult,
  LayoutDirection,
  DEFAULT_LAYOUT_CONFIG,
  LayoutGraphNode,
} from './layout.interface';

/**
 * Tree Layout implementation
 *
 * Uses a subtree-width-based algorithm for tree layout.
 * Each node's subtree width is calculated recursively from leaf node widths,
 * ensuring siblings never overlap regardless of subtree size.
 * Supports multiple directions: top-bottom, bottom-top, left-right, right-left.
 */
@Injectable()
export class TreeLayout extends BaseLayoutAlgorithm {
  readonly name = 'tree';
  readonly displayName = 'Tree Layout';
  readonly description = 'Hierarchical tree structure, ideal for mindmaps and org charts';

  /**
   * Apply tree layout to nodes
   */
  apply(nodes: CanvasNode[], edges: CanvasEdge[], config?: LayoutConfig): LayoutResult {
    const startTime = Date.now();
    const finalConfig = { ...DEFAULT_LAYOUT_CONFIG, ...config };

    if (nodes.length === 0) {
      return {
        nodes: [],
        edges: [],
        bounds: { minX: 0, minY: 0, maxX: 0, maxY: 0, width: 0, height: 0 },
        metadata: this.createMetadata(0, 0, startTime),
      };
    }

    // Build graph structure
    const graph = this.buildGraph(nodes, edges);

    // Calculate subtree widths recursively from leaf nodes upward
    const subtreeWidths = new Map<string, number>();
    this.calculateSubtreeWidths(
      graph.nodes,
      Array.from(graph.nodes.keys()),
      subtreeWidths,
      finalConfig,
    );

    // Position nodes using subtree widths
    const positionedNodes = this.positionNodes(
      graph.nodes,
      graph.roots,
      subtreeWidths,
      finalConfig,
    );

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
   * Calculate the width each subtree occupies, bottom-up from leaf nodes.
   *
   * For a leaf node the subtree width equals the node's own width.
   * For an internal node it is the maximum of:
   *   - the node's own width
   *   - the sum of all children's subtree widths + gaps between them
   *
   * This guarantees that sibling subtrees never overlap.
   */
  private calculateSubtreeWidths(
    nodeMap: Map<string, LayoutGraphNode>,
    nodeIds: string[],
    widths: Map<string, number>,
    config: Required<LayoutConfig>,
    visiting: Set<string> = new Set(),
  ): void {
    for (const nodeId of nodeIds) {
      const node = nodeMap.get(nodeId);
      if (!node) continue;

      // Already computed (may be reached via multiple paths in a forest)
      if (widths.has(nodeId)) continue;

      // Cycle guard: node is already on the current DFS path (back-edge).
      // LLM-generated graphs are not guaranteed acyclic; without this the
      // recursion overflows the stack. Break the cycle by treating it as a leaf.
      if (visiting.has(nodeId)) {
        widths.set(nodeId, node.node.width);
        continue;
      }
      visiting.add(nodeId);

      if (node.children.length === 0) {
        // Leaf node: subtree width = node width
        widths.set(nodeId, node.node.width);
      } else {
        // Recurse into children first
        this.calculateSubtreeWidths(nodeMap, node.children, widths, config, visiting);

        // Total children width = sum of each child's subtree width + gaps
        let totalChildrenWidth = 0;
        for (let i = 0; i < node.children.length; i++) {
          const childId = node.children[i];
          if (!childId) continue;

          totalChildrenWidth += widths.get(childId) ?? node.node.width;
          if (i < node.children.length - 1) {
            totalChildrenWidth += config.horizontalSpacing;
          }
        }

        // Subtree width = max(own width, children span)
        widths.set(nodeId, Math.max(node.node.width, totalChildrenWidth));
      }

      visiting.delete(nodeId);
    }
  }

  /**
   * Position all nodes.
   *
   * Roots are laid out side-by-side at depth 0, each occupying its full
   * subtree width.  Children are recursively placed under their parent,
   * centered over the parent's subtree span.
   */
  private positionNodes(
    nodeMap: Map<string, LayoutGraphNode>,
    roots: string[],
    subtreeWidths: Map<string, number>,
    config: Required<LayoutConfig>,
  ): CanvasNode[] {
    const positioned: CanvasNode[] = [];
    // Shared across roots so every node is positioned at most once — guards
    // against cyclic / multi-parent (LLM-generated) graphs that would otherwise
    // recurse infinitely or emit duplicate nodes.
    const visited = new Set<string>();

    // Place each root and its subtree side-by-side
    let currentX = 0;
    for (const rootId of roots) {
      const rootNode = nodeMap.get(rootId);
      if (!rootNode) continue;
      if (visited.has(rootId)) continue;
      visited.add(rootId);

      const subtreeWidth = subtreeWidths.get(rootId) ?? rootNode.node.width;

      // Center the root node over its subtree span
      const x = currentX + subtreeWidth / 2 - rootNode.node.width / 2;
      const y = this.getDepthPosition(0, config);

      positioned.push({ ...rootNode.node, x, y });

      // Recursively position children within the same horizontal span
      this.positionChildren(rootNode, nodeMap, positioned, currentX, subtreeWidths, config, visited);

      currentX += subtreeWidth + config.horizontalSpacing;
    }

    // Handle orphan nodes (not reachable from any root)
    const positionedIds = new Set(positioned.map(n => n.id));
    nodeMap.forEach(graphNode => {
      if (!positionedIds.has(graphNode.id)) {
        positioned.push({
          ...graphNode.node,
          x: currentX,
          y: this.getDepthPosition(graphNode.depth, config),
        });
        currentX += graphNode.node.width + config.horizontalSpacing;
      }
    });

    return positioned;
  }

  /**
   * Recursively position the children of a given parent node.
   *
   * @param parentNode    - The parent whose children are being placed
   * @param nodeMap       - Full graph node map
   * @param positioned    - Accumulator for positioned CanvasNodes
   * @param subtreeStartX - The left edge of the horizontal span reserved for
   *                        the parent's entire subtree
   * @param subtreeWidths - Pre-computed subtree widths
   * @param config        - Layout configuration
   */
  private positionChildren(
    parentNode: LayoutGraphNode,
    nodeMap: Map<string, LayoutGraphNode>,
    positioned: CanvasNode[],
    subtreeStartX: number,
    subtreeWidths: Map<string, number>,
    config: Required<LayoutConfig>,
    visited: Set<string> = new Set(),
  ): void {
    if (parentNode.children.length === 0) return;

    // Calculate the total span occupied by all children
    let totalChildrenWidth = 0;
    for (let i = 0; i < parentNode.children.length; i++) {
      const childId = parentNode.children[i];
      if (!childId) continue;

      totalChildrenWidth += subtreeWidths.get(childId) ?? 0;
      if (i < parentNode.children.length - 1) {
        totalChildrenWidth += config.horizontalSpacing;
      }
    }

    // Center children block over the parent's subtree span
    const parentSubtreeWidth = subtreeWidths.get(parentNode.id) ?? totalChildrenWidth;
    const childrenBlockStart = subtreeStartX + (parentSubtreeWidth - totalChildrenWidth) / 2;

    let currentX = childrenBlockStart;

    for (const childId of parentNode.children) {
      const childNode = nodeMap.get(childId);
      if (!childNode) continue;
      // Cycle / multi-parent guard: skip nodes already positioned on this pass.
      if (visited.has(childId)) continue;
      visited.add(childId);

      const childSubtreeWidth = subtreeWidths.get(childId) ?? childNode.node.width;

      // Center child node over its own subtree span
      const x = currentX + childSubtreeWidth / 2 - childNode.node.width / 2;
      const y = this.getDepthPosition(childNode.depth, config);

      positioned.push({ ...childNode.node, x, y });

      // Recurse into grandchildren
      this.positionChildren(childNode, nodeMap, positioned, currentX, subtreeWidths, config, visited);

      currentX += childSubtreeWidth + config.horizontalSpacing;
    }
  }

  /**
   * Get Y position based on depth and layout direction.
   */
  private getDepthPosition(depth: number, config: Required<LayoutConfig>): number {
    const position = config.padding + depth * config.verticalSpacing;

    switch (config.direction) {
      case LayoutDirection.TB:
        return position;
      case LayoutDirection.BT:
        return -position;
      case LayoutDirection.LR:
      case LayoutDirection.RL:
        // For horizontal layouts the caller swaps axes externally;
        // the depth axis is still returned as a Y value here.
        return position;
      default:
        return position;
    }
  }
}
