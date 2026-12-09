import { isDeepStrictEqual } from 'node:util';
import type { Canvas, CanvasEdge, CanvasNode } from '../../entities/canvas.entity';

type VersionedGraph = Pick<Canvas, 'version' | 'nodes' | 'edges'> &
  Partial<Pick<Canvas, 'name' | 'settings' | 'viewport'>>;

interface CollectionDelta<T> {
  upserts: T[];
  removals: string[];
  order?: string[];
}

export interface CanvasCommitDelta {
  canvasId: string;
  baseVersion: number;
  version: number;
  nodes?: CollectionDelta<CanvasNode>;
  edges?: CollectionDelta<CanvasEdge>;
  name?: Canvas['name'];
  settings?: Canvas['settings'];
  viewport?: Canvas['viewport'];
}

const MAX_DELTA_BYTES = 256 * 1024;

function indexById<T extends { id: string }>(items: readonly T[]): Map<string, T> | null {
  const index = new Map<string, T>();
  for (const item of items) {
    if (!item || typeof item.id !== 'string' || !item.id || index.has(item.id)) return null;
    index.set(item.id, item);
  }
  return index;
}

function collectionDelta<T extends { id: string }>(before: T[], after: T[]): CollectionDelta<T> | null | undefined {
  if (before === after) return undefined;
  const existing = indexById(before);
  const next = indexById(after);
  if (!existing || !next) return null;

  const removals = [...existing.keys()].filter(id => !next.has(id));
  const upserts = after.filter(item => !isDeepStrictEqual(existing.get(item.id), item));
  const defaultOrder = [
    ...[...existing.keys()].filter(id => next.has(id)),
    ...upserts.filter(item => !existing.has(item.id)).map(item => item.id),
  ];
  const order = [...next.keys()];
  const reordered = order.some((id, index) => id !== defaultOrder[index]);
  if (!removals.length && !upserts.length && !reordered) return undefined;

  return { upserts, removals, ...(reordered ? { order } : {}) };
}

/** Build a bounded patch from the rows on either side of one committed version. */
export function buildCanvasCommitDelta(canvasId: string, before: VersionedGraph, after: VersionedGraph): CanvasCommitDelta | undefined {
  if (!Number.isSafeInteger(before.version) || before.version < 0 || after.version !== before.version + 1) return;
  if (!Array.isArray(before.nodes) || !Array.isArray(after.nodes) || !Array.isArray(before.edges) || !Array.isArray(after.edges)) return;
  const nodes = collectionDelta(before.nodes, after.nodes);
  const edges = collectionDelta(before.edges, after.edges);
  if (nodes === null || edges === null) return;

  const delta: CanvasCommitDelta = { canvasId, baseVersion: before.version, version: after.version };
  if (nodes) delta.nodes = nodes;
  if (edges) delta.edges = edges;
  if (after.name !== undefined && before.name !== after.name) delta.name = after.name;
  if (after.settings !== undefined && !isDeepStrictEqual(before.settings, after.settings)) delta.settings = after.settings;
  if (after.viewport !== undefined && !isDeepStrictEqual(before.viewport, after.viewport)) delta.viewport = after.viewport;
  return Buffer.byteLength(JSON.stringify(delta)) <= MAX_DELTA_BYTES ? delta : undefined;
}
