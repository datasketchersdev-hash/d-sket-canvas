/**
 * node-text — shared node text serialization (#1119)
 *
 * Extracted from hybrid-fusion.stage.ts, vector-rerank.stage.ts,
 * and context-retrieval-pipeline.service.ts.
 */

import type { CanvasSnapshot } from '../context-retrieval.interface';

/** Build searchable text from a node's label + text fields. */
export function buildNodeText(node: CanvasSnapshot['nodes'][number]): string {
  return [node.data.label ?? '', node.data.text ?? ''].join(' ').trim();
}

/** Build text strings for all nodes in a canvas snapshot. */
export function buildNodeTexts(nodes: CanvasSnapshot['nodes']): string[] {
  return nodes.map(buildNodeText);
}
