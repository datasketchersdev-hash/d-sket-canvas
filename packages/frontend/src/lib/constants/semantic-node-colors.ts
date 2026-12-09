/**
 * Semantic default colors for canvas node types and diagram types (#983)
 *
 * Design rationale (SKILL.md Color Palette → CanvasColor index):
 *   '1' red    — stop / end / danger
 *   '2' orange — decision / milestone / warning
 *   '3' yellow — note / attention  (sticky default)
 *   '4' green  — start / go / leaf / success
 *   '5' blue   — process / actor / event / generic
 *   '6' purple — schema / root / central / data model
 *
 * Usage:
 *   import { resolveNodeColor } from '@/lib/constants/semantic-node-colors';
 *   const color = resolveNodeColor(node.data.color, node.data.type, diagramType);
 *
 * User-supplied node.data.color always wins (override guaranteed).
 */

import type { CanvasNodeType, CanvasColor } from '@/types';
import type { DiagramType } from '@/types/ai/generation';

// ---------------------------------------------------------------------------
// Node-type → default CanvasColor
// ---------------------------------------------------------------------------

/**
 * Semantic default color per node type.
 * Base types (text, file, link, group, embed, markdown) are intentionally
 * omitted — they have no inherent domain meaning and should stay uncolored
 * unless the user or diagram palette assigns one.
 */
export const NODE_TYPE_DEFAULT_COLOR: Partial<Record<CanvasNodeType, CanvasColor>> = {
  // ERD
  'erd-entity':           '6', // purple — data model / schema

  // Flowchart
  'flowchart-start':      '4', // green  — begin / go
  'flowchart-end':        '1', // red    — stop / terminate
  'flowchart-decision':   '2', // orange — branch / conditional
  'flowchart-process':    '5', // blue   — action / step

  // Mindmap
  'mindmap-root':         '6', // purple — central concept
  'mindmap-branch':       '5', // blue   — sub-topic
  'mindmap-leaf':         '4', // green  — detail / leaf

  // Sequence diagram
  'sequence-participant': '5', // blue   — actor / system

  // Org chart
  'org-profile':          '5', // blue   — person / role

  // Timeline
  'timeline-event':       '5', // blue   — event
  'timeline-milestone':   '2', // orange — highlight / milestone

  // Sticky note (matches defaultNodeConfig)
  'sticky':               '3', // yellow — note / attention
};

// ---------------------------------------------------------------------------
// Diagram-type → color palette
// ---------------------------------------------------------------------------

/**
 * Color palette for a diagram type.
 * - primary:   color for the most common node in this diagram
 * - secondary: color for supporting nodes
 * - accent:    color for special/highlight nodes
 */
export interface DiagramColorPalette {
  primary: CanvasColor;
  secondary: CanvasColor;
  accent: CanvasColor;
}

export const DIAGRAM_TYPE_COLORS: Partial<Record<DiagramType | 'custom', DiagramColorPalette>> = {
  flowchart:    { primary: '5', secondary: '2', accent: '4' }, // blue / orange / green
  mindmap:      { primary: '6', secondary: '5', accent: '4' }, // purple / blue / green
  erd:          { primary: '6', secondary: '5', accent: '3' }, // purple / blue / yellow
  sequence:     { primary: '5', secondary: '4', accent: '2' }, // blue / green / orange
  orgchart:     { primary: '5', secondary: '4', accent: '6' }, // blue / green / purple
  timeline:     { primary: '5', secondary: '2', accent: '4' }, // blue / orange / green
  architecture: { primary: '5', secondary: '6', accent: '2' }, // blue / purple / orange
  wireframe:    { primary: '5', secondary: '3', accent: '1' }, // blue / yellow / red
  process:      { primary: '5', secondary: '2', accent: '4' }, // blue / orange / green
  custom:       { primary: '5', secondary: '4', accent: '2' }, // blue / green / orange
};

// ---------------------------------------------------------------------------
// Utilities
// ---------------------------------------------------------------------------

/**
 * Returns the semantic default CanvasColor for a node type.
 *
 * Resolution order:
 *   1. Node-type semantic color (NODE_TYPE_DEFAULT_COLOR)
 *   2. Diagram-type primary color (DIAGRAM_TYPE_COLORS[diagramType].primary)
 *   3. undefined — caller decides the fallback
 *
 * @param nodeType    - CanvasNodeType of the node
 * @param diagramType - Optional diagram context (narrows palette when node type has no default)
 */
export function getDefaultNodeColor(
  nodeType: CanvasNodeType,
  diagramType?: DiagramType | string,
): CanvasColor | undefined {
  const typeColor = NODE_TYPE_DEFAULT_COLOR[nodeType];
  if (typeColor !== undefined) return typeColor;

  if (diagramType) {
    return (DIAGRAM_TYPE_COLORS as Record<string, DiagramColorPalette>)[diagramType]?.primary;
  }

  return undefined;
}

/**
 * Resolves the effective CanvasColor for a node, giving priority to the
 * user-supplied value so custom colors are always respected.
 *
 * @param userColor   - node.data.color (may be undefined when not customised)
 * @param nodeType    - CanvasNodeType of the node
 * @param diagramType - Optional diagram context
 */
export function resolveNodeColor(
  userColor: CanvasColor | undefined,
  nodeType: CanvasNodeType,
  diagramType?: DiagramType | string,
): CanvasColor | undefined {
  if (userColor !== undefined) return userColor; // user override always wins
  return getDefaultNodeColor(nodeType, diagramType);
}
