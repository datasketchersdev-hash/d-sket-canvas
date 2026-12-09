/**
 * Canvas JSON Utilities
 *
 * Shared JSON parsing and validation logic used by all LLM providers.
 * Extracted from ClaudeProvider to avoid inheritance coupling.
 *
 * #1154 hotfix: restored diagram-specific node types, ROLE_TO_TYPE promotion,
 * and roleSizes defaults that were inadvertently dropped during the #1142
 * claude.provider → canvas-json.utils consolidation (commit e7d1a739).
 */

import { Logger } from '@nestjs/common';
import { CanvasNode, CanvasEdge } from '../../../entities';
import { CanvasJsonResponse, CanvasJsonNode, CanvasJsonEdge } from '../prompts/templates';
import { DiagramType } from './llm-provider.interface';

const logger = new Logger('CanvasJsonUtils');

/**
 * Validation result returned by validateAndCleanCanvas
 */
export interface ValidationResult {
  canvas: CanvasJsonResponse;
  warnings: string[];
  /** #1179: Count of sequence-specific semantic issues (actor naming, chain edges) */
  sequenceIssueCount?: number | undefined;
}

/**
 * Parse JSON response from an LLM.
 * Handles both raw JSON and markdown-wrapped JSON (```json ... ```).
 * #1173: Uses Zod schema for runtime validation instead of manual type guard.
 */
export function parseCanvasJson(content: string): CanvasJsonResponse | null {
  try {
    // Use Zod-based parser (handles fence stripping + schema validation)
    // eslint-disable-next-line @typescript-eslint/no-var-requires
    const { parseAndValidateCanvasResponse } = require('./response-schema');
    const result = parseAndValidateCanvasResponse(content);

    if (!result.success) {
      logger.warn(`Invalid canvas JSON: ${result.error}`);
      return null;
    }

    // Map Zod output to existing CanvasJsonResponse shape
    return result.data as unknown as CanvasJsonResponse;
  } catch (error) {
    logger.error('Failed to parse canvas JSON', error);
    logger.debug(`Raw content: ${content.substring(0, 500)}...`);
    return null;
  }
}

/**
 * Validate and clean canvas JSON response.
 *
 * Applies the following checks in order:
 *   1. Basic field validation + default injection
 *   2. Duplicate node ID renumbering
 *   3. Edge reference validation
 *   4. Self-loop removal
 *   5. Duplicate edge removal
 *   6. Connectivity analysis — warnings only
 *   7. Diagram-type structural validation — warnings only
 */
export function validateAndCleanCanvas(
  canvas: CanvasJsonResponse,
  diagramType?: DiagramType,
): ValidationResult {
  // #1154: restored diagram-specific node types dropped in e7d1a739
  const validNodeTypes = new Set([
    'text',
    'file',
    'link',
    'group',
    'markdown',
    // Mindmap
    'mindmap-root',
    'mindmap-branch',
    'mindmap-leaf',
    // Flowchart
    'flowchart-start',
    'flowchart-end',
    'flowchart-process',
    'flowchart-decision',
    // Sequence
    'sequence-participant',
    // ERD
    'erd-entity',
    // Org Chart
    'org-profile',
    // Timeline
    'timeline-event',
    'timeline-milestone',
  ]);

  // #1154: Map diagramRole → canonical node type.
  // When the LLM emits type:"text" + diagramRole:"sequence-participant", promote
  // the node to the correct specialised type so the FE renders the right component.
  const ROLE_TO_TYPE: Record<string, string> = {
    'mindmap-root': 'mindmap-root',
    'mindmap-branch': 'mindmap-branch',
    'mindmap-leaf': 'mindmap-leaf',
    'flowchart-start': 'flowchart-start',
    'flowchart-end': 'flowchart-end',
    'flowchart-process': 'flowchart-process',
    'flowchart-decision': 'flowchart-decision',
    'sequence-participant': 'sequence-participant',
    'erd-entity': 'erd-entity',
    'org-profile': 'org-profile',
    'timeline-event': 'timeline-event',
    'timeline-milestone': 'timeline-milestone',
  };

  // #1154: Role-based default sizes so layout algorithms use correct node dimensions.
  const ROLE_SIZES: Record<string, { w: number; h: number }> = {
    'flowchart-start': { w: 120, h: 48 },
    'flowchart-end': { w: 120, h: 48 },
    'flowchart-decision': { w: 160, h: 100 },
    'flowchart-process': { w: 200, h: 80 },
    'mindmap-root': { w: 200, h: 80 },
    'mindmap-branch': { w: 160, h: 60 },
    'sequence-participant': { w: 160, h: 60 },
  };

  const validSides = new Set(['top', 'right', 'bottom', 'left']);
  const validColors = new Set(['1', '2', '3', '4', '5', '6']);
  const warnings: string[] = [];

  // ------------------------------------------------------------------
  // 1 & 2. Basic node validation + duplicate ID renumbering
  // ------------------------------------------------------------------
  const seenIds = new Map<string, number>();
  const validNodes: CanvasJsonNode[] = [];

  for (const node of canvas.nodes) {
    if (!node.id || typeof node.id !== 'string') {
      logger.warn('Skipping node with missing/invalid id');
      continue;
    }

    // #1154: Promote generic "text" nodes to specialised type via diagramRole.
    // Covers the common LLM pattern: type:"text" + diagramRole:"sequence-participant".
    if (node.type === 'text' && node.diagramRole && ROLE_TO_TYPE[node.diagramRole]) {
      node.type = ROLE_TO_TYPE[node.diagramRole] as CanvasJsonNode['type'];
    }

    if (!node.type || !validNodeTypes.has(node.type)) {
      logger.warn(`Skipping node "${node.id}" with invalid type: ${node.type}`);
      continue;
    }

    // #1154: Apply role-based default sizes; fallback to generic 200×80.
    // Try diagramRole first (e.g. the LLM set diagramRole:"sequence-participant"),
    // then node.type itself (e.g. the LLM already set type:"sequence-participant").
    const roleDefault = ROLE_SIZES[node.diagramRole ?? ''] ?? ROLE_SIZES[node.type ?? ''];
    if (!node.width || typeof node.width !== 'number' || node.width <= 0) {
      node.width = roleDefault?.w ?? 200;
    }
    if (!node.height || typeof node.height !== 'number' || node.height <= 0) {
      node.height = roleDefault?.h ?? 80;
    }

    // #1174: Normalize coordinates — LayoutService handles final positioning.
    // For most diagrams, force x=0,y=0 so layout algorithms compute positions.
    // Exception: sequence diagrams use x as column index and y as row ordering
    // (participants at y=0, messages at y>0) — these are semantic, not pixel coords.
    if (diagramType && diagramType !== DiagramType.SEQUENCE) {
      node.x = 0;
      node.y = 0;
    } else {
      if (typeof node.x !== 'number') node.x = 0;
      if (typeof node.y !== 'number') node.y = 0;
    }

    if (node.color && !validColors.has(node.color)) {
      node.color = undefined;
    }

    const originalId = node.id;
    const occurrenceCount = (seenIds.get(originalId) ?? 0) + 1;
    seenIds.set(originalId, occurrenceCount);

    if (occurrenceCount > 1) {
      const newId = `${originalId}_${occurrenceCount}`;
      logger.warn(`Duplicate node id "${originalId}" renumbered to "${newId}"`);
      warnings.push(`Duplicate node id "${originalId}" renumbered to "${newId}"`);
      node.id = newId;
    }

    validNodes.push(node);
  }

  const nodeIds = new Set(validNodes.map(n => n.id));

  // ------------------------------------------------------------------
  // 3, 4 & 5. Edge validation
  // ------------------------------------------------------------------
  const validEdges: CanvasJsonEdge[] = [];
  const edgePairSeen = new Set<string>();

  for (const edge of canvas.edges) {
    if (!edge.id || typeof edge.id !== 'string') {
      logger.warn('Skipping edge with missing/invalid id');
      continue;
    }

    if (!edge.fromNode || !nodeIds.has(edge.fromNode)) {
      logger.warn(`Skipping edge "${edge.id}": invalid fromNode "${edge.fromNode}"`);
      continue;
    }

    if (!edge.toNode || !nodeIds.has(edge.toNode)) {
      logger.warn(`Skipping edge "${edge.id}": invalid toNode "${edge.toNode}"`);
      continue;
    }

    if (edge.fromNode === edge.toNode) {
      const msg = `Self-referencing edge "${edge.id}" removed (node "${edge.fromNode}")`;
      logger.warn(msg);
      warnings.push(msg);
      continue;
    }

    const pairKey = `${edge.fromNode}->${edge.toNode}`;
    if (edgePairSeen.has(pairKey)) {
      const msg = `Duplicate edge "${edge.id}" (${edge.fromNode} -> ${edge.toNode}) removed`;
      logger.warn(msg);
      warnings.push(msg);
      continue;
    }
    edgePairSeen.add(pairKey);

    if (edge.fromSide && !validSides.has(edge.fromSide)) {
      edge.fromSide = undefined;
    }
    if (edge.toSide && !validSides.has(edge.toSide)) {
      edge.toSide = undefined;
    }

    validEdges.push(edge);
  }

  const removedNodes = canvas.nodes.length - validNodes.length;
  const removedEdges = canvas.edges.length - validEdges.length;
  if (removedNodes > 0 || removedEdges > 0) {
    logger.warn(`Validation removed ${removedNodes} invalid nodes, ${removedEdges} invalid edges`);
  }

  // ------------------------------------------------------------------
  // 6. Connectivity analysis
  // ------------------------------------------------------------------
  if (validEdges.length > 0) {
    const connectedNodeIds = new Set<string>();
    for (const edge of validEdges) {
      connectedNodeIds.add(edge.fromNode);
      connectedNodeIds.add(edge.toNode);
    }

    for (const node of validNodes) {
      if (!connectedNodeIds.has(node.id)) {
        const msg = `Isolated node detected: "${node.id}" (not connected to any edge)`;
        logger.warn(msg);
        warnings.push(msg);
      }
    }
  }

  // ------------------------------------------------------------------
  // 7. Diagram-type structural validation
  // ------------------------------------------------------------------
  if (diagramType) {
    validateDiagramStructure(diagramType, validNodes, validEdges, warnings);
  }

  // #1179: Count sequence-specific issues for retry decision
  const sequenceIssueCount =
    diagramType === DiagramType.SEQUENCE
      ? warnings.filter(w => w.startsWith('[sequence]')).length
      : undefined;

  return {
    canvas: {
      nodes: validNodes,
      edges: validEdges,
      summary: canvas.summary,
    },
    warnings,
    sequenceIssueCount,
  };
}

/**
 * Diagram-type-specific structural checks (warnings only).
 */
function validateDiagramStructure(
  diagramType: DiagramType,
  nodes: CanvasJsonNode[],
  edges: CanvasJsonEdge[],
  warnings: string[],
): void {
  switch (diagramType) {
    case DiagramType.FLOWCHART: {
      const hasIncoming = new Set(edges.map(e => e.toNode));
      const hasOutgoing = new Set(edges.map(e => e.fromNode));

      const startCount = nodes.filter(n => !hasIncoming.has(n.id)).length;
      const endCount = nodes.filter(n => !hasOutgoing.has(n.id)).length;

      if (startCount === 0) {
        const msg = `[flowchart] No start node found (every node has an incoming edge)`;
        logger.warn(msg);
        warnings.push(msg);
      }
      if (endCount === 0) {
        const msg = `[flowchart] No end node found (every node has an outgoing edge)`;
        logger.warn(msg);
        warnings.push(msg);
      }
      break;
    }

    case DiagramType.SEQUENCE: {
      const participantCount = nodes.filter(n => n.y === 0).length;
      if (participantCount < 2) {
        const msg = `[sequence] Expected at least 2 participant nodes (y=0), found ${participantCount}`;
        logger.warn(msg);
        warnings.push(msg);
      }

      // #1163: Detect pixel-coordinate anti-pattern — LLM emitted raw x coords
      // (e.g., x=-845 for every step) instead of column indices (0,1,2,...).
      // When all message-step x values are identical the layout collapses to one column.
      const messageSteps = nodes.filter(n => n.y > 0);
      if (messageSteps.length >= 2) {
        const xValues = messageSteps.map(n => n.x ?? 0);
        const uniqueX = new Set(xValues);
        if (uniqueX.size === 1) {
          const sharedX = xValues[0];
          const msg = `[sequence] All ${messageSteps.length} message-step nodes share the same x value (${sharedX}). x must be a column index (0,1,2,...), not a pixel coordinate — layout will collapse to one column.`;
          logger.warn(msg);
          warnings.push(msg);
        }
      }

      // #1162: Detect single-source anti-pattern — all messages from one participant.
      // Count how many cross-column edges (fromSide:"right"/"left") originate from each x-column.
      // Proxy: tally edge fromNode's x value (via node lookup) for non-vertical edges.
      if (edges.length > 0) {
        const nodeXMap = new Map(nodes.map(n => [n.id, n.x ?? 0]));
        const sourceCounts = new Map<number, number>();
        for (const edge of edges) {
          // Only count horizontal (cross-participant) edges
          if (edge.fromSide === 'right' || edge.fromSide === 'left') {
            const col = nodeXMap.get(edge.fromNode) ?? 0;
            sourceCounts.set(col, (sourceCounts.get(col) ?? 0) + 1);
          }
        }
        if (sourceCounts.size > 0) {
          const totalHoriz = [...sourceCounts.values()].reduce((a, b) => a + b, 0);
          const maxCount = Math.max(...sourceCounts.values());
          if (totalHoriz >= 3 && maxCount / totalHoriz > 0.8) {
            const dominantCol = [...sourceCounts.entries()].find(([, v]) => v === maxCount)?.[0];
            const msg = `[sequence] Single-source anti-pattern detected: column ${dominantCol} originates ${maxCount}/${totalHoriz} (${Math.round((maxCount / totalHoriz) * 100)}%) of horizontal edges. Redistribute messages across participants.`;
            logger.warn(msg);
            warnings.push(msg);
          }
        }
      }

      // #1179: Detect participants with empty/blank text (actor naming failure)
      const participants = nodes.filter(n => n.y === 0);
      for (const p of participants) {
        const text = (p.text ?? '').trim();
        if (!text) {
          const msg = `[sequence] Participant "${p.id}" has empty text — every participant MUST have an actor/system name`;
          logger.warn(msg);
          warnings.push(msg);
        }
      }

      // #1179: Detect action-named participants (e.g., "Validate input" as participant)
      const actionVerbs = [
        'validate',
        'generate',
        'send',
        'receive',
        'check',
        'create',
        'process',
        'return',
        'query',
      ];
      for (const p of participants) {
        const text = (p.text ?? '').trim().toLowerCase();
        if (text && actionVerbs.some(v => text.startsWith(v))) {
          const msg = `[sequence] Participant "${p.id}" text "${p.text}" looks like an action, not an actor name. Participants should be nouns (e.g., "User", "Auth Service")`;
          logger.warn(msg);
          warnings.push(msg);
        }
      }

      // #1179: Detect text→text chain edges (same column vertical edges between message nodes)
      if (edges.length > 0) {
        const nodeMap = new Map(nodes.map(n => [n.id, n]));
        for (const edge of edges) {
          const from = nodeMap.get(edge.fromNode);
          const to = nodeMap.get(edge.toNode);
          if (from && to && from.y > 0 && to.y > 0 && from.x === to.x && from.x !== undefined) {
            // Same column vertical edge between two message nodes
            const msg = `[sequence] Same-column message chain: "${edge.fromNode}" → "${edge.toNode}" (both in column ${from.x}). Cross-column edges expected for sequence diagrams.`;
            logger.warn(msg);
            warnings.push(msg);
          }
        }
      }

      break;
    }

    case DiagramType.ORGCHART: {
      const hasIncoming = new Set(edges.map(e => e.toNode));
      const rootCount = nodes.filter(n => !hasIncoming.has(n.id)).length;

      if (rootCount !== 1) {
        const msg = `[orgchart] Expected exactly 1 root node, found ${rootCount}`;
        logger.warn(msg);
        warnings.push(msg);
      }
      break;
    }

    case DiagramType.ERD: {
      if (nodes.length < 2) {
        const msg = `[erd] Expected at least 2 entity nodes, found ${nodes.length}`;
        logger.warn(msg);
        warnings.push(msg);
      }
      if (edges.length < 1) {
        const msg = `[erd] Expected at least 1 relationship edge, found ${edges.length}`;
        logger.warn(msg);
        warnings.push(msg);
      }
      break;
    }

    default:
      break;
  }
}

/**
 * Convert a raw CanvasJsonNode to a CanvasNode entity.
 */
export function convertJsonNode(jsonNode: CanvasJsonNode): CanvasNode {
  return {
    id: jsonNode.id,
    type: jsonNode.type,
    x: jsonNode.x,
    y: jsonNode.y,
    width: jsonNode.width,
    height: jsonNode.height,
    ...(jsonNode.text && { text: jsonNode.text }),
    ...(jsonNode.color && { color: jsonNode.color }),
    ...(jsonNode.label && { label: jsonNode.label }),
    ...(jsonNode.diagramRole && { diagramRole: jsonNode.diagramRole }),
  };
}

/**
 * Convert a raw CanvasJsonEdge to a CanvasEdge entity.
 */
export function convertJsonEdge(jsonEdge: CanvasJsonEdge, diagramType?: string): CanvasEdge {
  // #32: Diagram-type-specific default edge styles
  const defaultEdgeTypes = {
    flowchart: 'smoothstep',
    erd: 'straight',
    sequence: 'step',
  } as const;
  const edgeType =
    jsonEdge.edgeType ||
    (diagramType && diagramType in defaultEdgeTypes
      ? defaultEdgeTypes[diagramType as keyof typeof defaultEdgeTypes]
      : undefined);

  return {
    id: jsonEdge.id,
    fromNode: jsonEdge.fromNode,
    toNode: jsonEdge.toNode,
    ...(jsonEdge.fromSide && { fromSide: jsonEdge.fromSide }),
    ...(jsonEdge.toSide && { toSide: jsonEdge.toSide }),
    ...(jsonEdge.label && { label: jsonEdge.label }),
    ...(jsonEdge.color && { color: jsonEdge.color }),
    ...(edgeType && { edgeType }),
  };
}
