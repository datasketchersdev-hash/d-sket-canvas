/**
 * Canvas Serializer Service
 *
 * Converts canvas nodes/edges into LLM-readable text for AI report generation.
 * Implements AI-001 serialization spec (v2):
 *  - Coordinate/style data stripped; only semantic text + relationships
 *  - Group hierarchy detected via bounding-box containment
 *  - Edge direction: `direction` field (FE-001) > `fromEnd/toEnd` fallback
 *  - lineStyle dashed + dotted treated identically (점선 관계)
 *  - Truncate: max 50 nodes, priority = most-connected nodes first
 */

import { Injectable, Logger } from '@nestjs/common';
import { CanvasNode, CanvasEdge } from '../../../entities/canvas.entity';

/**
 * Result of canvas serialization
 */
export interface SerializeResult {
  /** LLM-readable text representation */
  text: string;
  /** Whether nodes were truncated */
  truncated: boolean;
  /** Number of nodes actually included */
  includedNodeCount: number;
}

@Injectable()
export class CanvasSerializerService {
  private readonly logger = new Logger(CanvasSerializerService.name);

  /** Default max nodes included in serialization */
  private readonly DEFAULT_MAX_NODES = 50;

  /**
   * Serialize canvas nodes + edges into LLM-readable text
   */
  serialize(
    nodes: CanvasNode[],
    edges: CanvasEdge[],
    maxNodes = this.DEFAULT_MAX_NODES,
  ): SerializeResult {
    if (!nodes || nodes.length === 0) {
      return { text: '(캔버스가 비어있습니다)', truncated: false, includedNodeCount: 0 };
    }

    // Truncate: sort by connectivity (most-connected first)
    const truncated = nodes.length > maxNodes;
    const includedNodes = truncated
      ? this.sortByConnectivity(nodes, edges).slice(0, maxNodes)
      : nodes;

    const includedIds = new Set(includedNodes.map(n => n.id));

    // Only include edges where both endpoints are included
    const includedEdges = edges.filter(
      e => includedIds.has(e.fromNode) && includedIds.has(e.toNode),
    );

    // Build node map for edge label resolution
    const nodeMap = new Map<string, CanvasNode>(includedNodes.map(n => [n.id, n]));

    // Detect group hierarchy
    const groupChildren = this.buildGroupTree(includedNodes);

    // Serialize nodes (root-level first, grouped children indented)
    const rootNodes = includedNodes.filter(n => !this.isChildOf(n, includedNodes, groupChildren));
    const nodeLines = this.serializeNodes(rootNodes, includedNodes, groupChildren, nodeMap);

    // Serialize edges
    const edgeSection = this.serializeEdges(includedEdges, nodeMap);

    // Compose final text
    const sections: string[] = [];
    if (nodeLines.trim()) sections.push(nodeLines.trim());
    if (edgeSection.trim()) sections.push('[연결]\n' + edgeSection.trim());

    const text = sections.join('\n\n');

    this.logger.debug(
      `Serialized canvas: ${includedNodes.length} nodes, ${includedEdges.length} edges` +
        (truncated ? ` (truncated from ${nodes.length})` : ''),
    );

    return {
      text,
      truncated,
      includedNodeCount: includedNodes.length,
    };
  }

  // ============================================================================
  // Node Serialization
  // ============================================================================

  private serializeNodes(
    rootNodes: CanvasNode[],
    allNodes: CanvasNode[],
    groupChildren: Map<string, CanvasNode[]>,
    _nodeMap: Map<string, CanvasNode>,
  ): string {
    const lines: string[] = [];

    for (const node of rootNodes) {
      lines.push(this.serializeNode(node, 0));

      // Serialize children of group nodes
      const children = groupChildren.get(node.id) ?? [];
      for (const child of children) {
        lines.push(this.serializeNode(child, 1));
      }
    }

    return lines.join('\n');
  }

  private serializeNode(node: CanvasNode, depth: number): string {
    const indent = '  '.repeat(depth);
    const text = this.extractNodeText(node);

    switch (node.type) {
      case 'group':
        return `${indent}[그룹] ${node.label ?? text ?? '(unnamed group)'}:`;
      case 'link':
        return `${indent}[링크] ${node.text ?? ''} (${node.url ?? ''})`.trim();
      case 'file':
        return `${indent}[파일] ${node.file ?? ''}`;
      case 'markdown':
        return `${indent}[마크다운] ${this.stripMarkdown(text ?? '')}`;
      default:
        return `${indent}[노드] ${text ?? ''}`;
    }
  }

  /**
   * Extract meaningful text content from a node
   */
  private extractNodeText(node: CanvasNode): string | undefined {
    if (node.type === 'group') return node.label;
    if (node.type === 'file') return node.file;
    if (node.type === 'link') return node.url ?? node.text;
    return node.text;
  }

  /**
   * Strip basic markdown syntax for LLM readability
   */
  private stripMarkdown(text: string): string {
    return text
      .replace(/#{1,6}\s+/g, '') // headers
      .replace(/\*\*(.*?)\*\*/g, '$1') // bold
      .replace(/\*(.*?)\*/g, '$1') // italic
      .replace(/`{1,3}(.*?)`{1,3}/gs, '$1') // code
      .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1') // links
      .replace(/^\s*[-*+]\s+/gm, '') // list items
      .replace(/\n{3,}/g, '\n\n') // extra newlines
      .trim();
  }

  // ============================================================================
  // Group Hierarchy
  // ============================================================================

  /**
   * Build group-to-children map based on bounding-box containment
   * A node is considered a child if its center point is inside a group node's bounds
   */
  private buildGroupTree(nodes: CanvasNode[]): Map<string, CanvasNode[]> {
    const groupNodes = nodes.filter(n => n.type === 'group');
    const nonGroupNodes = nodes.filter(n => n.type !== 'group');
    const groupChildren = new Map<string, CanvasNode[]>();

    for (const group of groupNodes) {
      groupChildren.set(group.id, []);
      const gx = group.x ?? 0;
      const gy = group.y ?? 0;
      const gw = group.width ?? 400;
      const gh = group.height ?? 300;

      for (const node of nonGroupNodes) {
        const nx = (node.x ?? 0) + (node.width ?? 0) / 2;
        const ny = (node.y ?? 0) + (node.height ?? 0) / 2;

        if (nx >= gx && nx <= gx + gw && ny >= gy && ny <= gy + gh) {
          groupChildren.get(group.id)!.push(node);
        }
      }
    }

    return groupChildren;
  }

  /**
   * Check if a node is a child of any group node
   */
  private isChildOf(
    node: CanvasNode,
    allNodes: CanvasNode[],
    groupChildren: Map<string, CanvasNode[]>,
  ): boolean {
    if (node.type === 'group') return false;
    for (const children of groupChildren.values()) {
      if (children.some(c => c.id === node.id)) return true;
    }
    return false;
  }

  // ============================================================================
  // Edge Serialization
  // ============================================================================

  /**
   * Serialize edges to readable relationship text
   * Priority: `direction` field (FE-001) → `fromEnd/toEnd` fallback
   */
  private serializeEdges(edges: CanvasEdge[], nodeMap: Map<string, CanvasNode>): string {
    const lines: string[] = [];

    for (const edge of edges) {
      const fromNode = nodeMap.get(edge.fromNode);
      const toNode = nodeMap.get(edge.toNode);

      if (!fromNode || !toNode) continue;

      const fromLabel = this.extractNodeText(fromNode) ?? fromNode.id;
      const toLabel = this.extractNodeText(toNode) ?? toNode.id;
      const arrow = this.resolveArrow(edge);
      const isDashed = this.isDashedEdge(edge);
      const label = edge.label ? ` --${edge.label}-->` : '';

      let line: string;

      if (isDashed) {
        // 점선 표현
        const dottedArrow = this.resolveDashedArrow(edge);
        line = `  ${fromLabel} ${dottedArrow}${edge.label ? `(${edge.label})` : '(관계)'}${dottedArrow.endsWith('>') ? '' : '···>'}  ${toLabel}`;
        // Simplify: always use the dashed pattern
        line = `  ${fromLabel} ···${edge.label ? `(${edge.label})` : '(관계)'}···> ${toLabel}`;
        if (arrow === '↔') {
          line = `  ${fromLabel} <···${edge.label ? `(${edge.label})` : '(관계)'}···> ${toLabel}`;
        }
      } else {
        // 실선 표현
        if (label) {
          line = `  ${fromLabel} --${edge.label}--> ${toLabel}`;
          if (arrow === '↔') {
            line = `  ${fromLabel} <--${edge.label}--> ${toLabel}`;
          } else if (arrow === '─') {
            line = `  ${fromLabel} --${edge.label}-- ${toLabel}`;
          }
        } else {
          line = `  ${fromLabel} ${arrow} ${toLabel}`;
        }
      }

      lines.push(line);
    }

    return lines.join('\n');
  }

  /**
   * Resolve edge arrow direction symbol
   * Priority: `direction` (FE-001) → `fromEnd/toEnd` fallback
   */
  private resolveArrow(edge: CanvasEdge): '→' | '↔' | '─' {
    if (edge.direction !== undefined) {
      if (edge.direction === 'forward') return '→';
      if (edge.direction === 'both') return '↔';
      return '─';
    }

    // Legacy fallback: fromEnd/toEnd
    const hasFrom = edge.fromEnd === 'arrow';
    const hasTo = edge.toEnd === 'arrow';
    if (hasFrom && hasTo) return '↔';
    if (hasTo) return '→';
    return '─';
  }

  /**
   * Check if edge should be rendered as dashed (점선)
   * lineStyle: dashed | dotted → both treated as dashed (spec v2)
   * fallback: `dashed: true`
   */
  private isDashedEdge(edge: CanvasEdge): boolean {
    if (edge.lineStyle === 'dashed' || edge.lineStyle === 'dotted') return true;
    if (edge.dashed === true) return true;
    return false;
  }

  private resolveDashedArrow(edge: CanvasEdge): string {
    const dir = this.resolveArrow(edge);
    if (dir === '↔') return '<···';
    return '···';
  }

  // ============================================================================
  // Truncation Priority
  // ============================================================================

  /**
   * Sort nodes by connectivity (most-connected first), then by text length
   * Group nodes are always prioritized as they provide context
   */
  private sortByConnectivity(nodes: CanvasNode[], edges: CanvasEdge[]): CanvasNode[] {
    // Count connections per node
    const connectionCount = new Map<string, number>(nodes.map(n => [n.id, 0]));
    for (const edge of edges) {
      const from = connectionCount.get(edge.fromNode);
      const to = connectionCount.get(edge.toNode);
      if (from !== undefined) connectionCount.set(edge.fromNode, from + 1);
      if (to !== undefined) connectionCount.set(edge.toNode, to + 1);
    }

    return [...nodes].sort((a, b) => {
      // Group nodes first
      if (a.type === 'group' && b.type !== 'group') return -1;
      if (a.type !== 'group' && b.type === 'group') return 1;

      // Then by connection count (descending)
      const connDiff = (connectionCount.get(b.id) ?? 0) - (connectionCount.get(a.id) ?? 0);
      if (connDiff !== 0) return connDiff;

      // Then by text length (more content = higher priority)
      const aLen = (this.extractNodeText(a) ?? '').length;
      const bLen = (this.extractNodeText(b) ?? '').length;
      return bLen - aLen;
    });
  }
}
