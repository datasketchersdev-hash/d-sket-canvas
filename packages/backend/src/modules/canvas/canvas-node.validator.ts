import { BadRequestException } from '@nestjs/common';
import { CanvasNode, CanvasEdge } from '../../entities/canvas.entity';

/**
 * Valid node types per JSON Canvas 1.0 spec + D-SKET custom extensions.
 * Extracted here so both canvas.service.ts and tests can reference the same list.
 */
export const VALID_NODE_TYPES = [
  // JSON Canvas 1.0
  'text',
  'file',
  'link',
  'group',
  // D-SKET extensions
  'sticky',
  'embed',
  'markdown',
  'erd-entity',
  'flowchart-decision',
  'flowchart-start',
  'flowchart-end',
  'flowchart-process',
  'mindmap-root',
  'mindmap-branch',
  'mindmap-leaf',
  'sequence-participant',
  'org-profile',
  'timeline-event',
  'timeline-milestone',
] as const;

const VALID_SIDES = ['top', 'right', 'bottom', 'left'] as const;
const VALID_ENDS = ['none', 'arrow'] as const;

/**
 * Validate nodes according to JSON Canvas 1.0 spec.
 * Extracted from CanvasService to keep the service focused on business logic.
 *
 * @throws BadRequestException on first invalid node
 */
export function validateNodes(nodes: CanvasNode[]): void {
  const nodeIds = new Set<string>();

  for (const node of nodes) {
    if (!node.id) {
      throw new BadRequestException('Node must have an id');
    }
    if (!node.type || !(VALID_NODE_TYPES as readonly string[]).includes(node.type)) {
      throw new BadRequestException(`Node "${node.id}" has invalid type "${node.type}"`);
    }
    if (typeof node.x !== 'number' || typeof node.y !== 'number') {
      throw new BadRequestException(`Node "${node.id}" must have numeric x and y coordinates`);
    }
    if (typeof node.width !== 'number' || node.width < 1) {
      throw new BadRequestException(`Node "${node.id}" must have a positive width`);
    }
    if (typeof node.height !== 'number' || node.height < 1) {
      throw new BadRequestException(`Node "${node.id}" must have a positive height`);
    }
    if (nodeIds.has(node.id)) {
      throw new BadRequestException(`Duplicate node ID: "${node.id}"`);
    }
    nodeIds.add(node.id);

    // Type-specific validation
    if (node.type === 'text' && node.text === undefined) {
      throw new BadRequestException(`Text node "${node.id}" must have a text property`);
    }
    // 'file', 'link', 'group' — no additional required fields
  }
}

/**
 * Validate edges according to JSON Canvas 1.0 spec.
 * Extracted from CanvasService to keep the service focused on business logic.
 *
 * @throws BadRequestException on first invalid edge
 */
export function validateEdges(edges: CanvasEdge[], nodes: CanvasNode[]): void {
  const nodeIds = new Set(nodes.map(n => n.id));
  const edgeIds = new Set<string>();

  for (const edge of edges) {
    if (!edge.id) {
      throw new BadRequestException('Edge must have an id');
    }
    if (!edge.fromNode) {
      throw new BadRequestException(`Edge "${edge.id}" must have a fromNode`);
    }
    if (!edge.toNode) {
      throw new BadRequestException(`Edge "${edge.id}" must have a toNode`);
    }
    if (edgeIds.has(edge.id)) {
      throw new BadRequestException(`Duplicate edge ID: "${edge.id}"`);
    }
    edgeIds.add(edge.id);

    if (!nodeIds.has(edge.fromNode)) {
      throw new BadRequestException(
        `Edge "${edge.id}" references non-existent node: "${edge.fromNode}"`,
      );
    }
    if (!nodeIds.has(edge.toNode)) {
      throw new BadRequestException(
        `Edge "${edge.id}" references non-existent node: "${edge.toNode}"`,
      );
    }

    if (edge.fromSide && !(VALID_SIDES as readonly string[]).includes(edge.fromSide)) {
      throw new BadRequestException(`Edge "${edge.id}" has invalid fromSide: "${edge.fromSide}"`);
    }
    if (edge.toSide && !(VALID_SIDES as readonly string[]).includes(edge.toSide)) {
      throw new BadRequestException(`Edge "${edge.id}" has invalid toSide: "${edge.toSide}"`);
    }
    if (edge.fromEnd && !(VALID_ENDS as readonly string[]).includes(edge.fromEnd)) {
      throw new BadRequestException(`Edge "${edge.id}" has invalid fromEnd: "${edge.fromEnd}"`);
    }
    if (edge.toEnd && !(VALID_ENDS as readonly string[]).includes(edge.toEnd)) {
      throw new BadRequestException(`Edge "${edge.id}" has invalid toEnd: "${edge.toEnd}"`);
    }
  }
}
