/**
 * StructuringNormalizer (#1097)
 *
 * Cross-array consistency checks applied to every StructuringResult before it
 * is broadcast to the client.  All operations are O(n) via Set/Map lookups.
 *
 * Rules (in order):
 *  1. Deduplicate additions by id — keep last occurrence (AI sometimes repeats ids)
 *  2. Removals win — ids present in both removals and (additions | modifications)
 *     are dropped from the latter arrays with a warning
 *  3. Edge source/target existence — edge additions whose source or target is not
 *     in {existingNodes ∪ addedNodes} are dropped with a warning
 *  4. Modifications for unknown ids — modifications targeting an id that is not in
 *     {existingNodes ∪ existingEdges} are dropped with a warning
 *  5. Edge degree penalty (#1145) — edge additions that would push a node's total
 *     degree (in + out) past the block threshold are dropped with a warning
 *  6. Edge age penalty (#1146) — edge additions connecting an "old" node
 *     (createdAt > AGE_THRESHOLD_MIN minutes ago) to a graph-distant node
 *     (shortest-path >= 2) are dropped unless cosine similarity >= EDGE_AGE_SIM_OVERRIDE
 */

import { Logger } from '@nestjs/common';
import { StructuringResult } from './structuring-strategy.interface';

type Addition = StructuringResult['additions'][number];
type Modification = StructuringResult['modifications'][number];

// ─── Rule 5: Edge degree penalty ──────────────────────────────────────────────

/**
 * Default piecewise cost table indexed by node degree (in+out).
 *
 * Index = current total degree of the node BEFORE the new edge is added.
 * Value = relative cost of adding one more edge:
 *   0-3 → 1  (normal — no penalty)
 *   4   → 2  (elevated)
 *   5   → 5  (high)
 *   6   → 15 (very high)
 *   7+  → Infinity → edge is BLOCKED (dropped)
 *
 * Override via EDGE_DEGREE_COST_TABLE env var (comma-separated, "Infinity" allowed).
 * Example: EDGE_DEGREE_COST_TABLE=1,1,1,1,2,5,15
 */
export const DEFAULT_EDGE_COST_TABLE: readonly number[] = [1, 1, 1, 1, 2, 5, 15] as const;

/** Returns the cost of adding an edge to a node with the given current total degree. */
export function edgeDegCost(degree: number, costTable: readonly number[]): number {
  return degree < costTable.length ? (costTable[degree] ?? Infinity) : Infinity;
}

/**
 * Parse EDGE_DEGREE_COST_TABLE env-var string into a number[].
 * Accepts comma-separated values; "Infinity" (case-insensitive) is supported.
 * Returns DEFAULT_EDGE_COST_TABLE on any parse failure.
 */
export function parseEdgeCostTable(raw: string): readonly number[] {
  const trimmed = raw.trim();
  if (!trimmed) return DEFAULT_EDGE_COST_TABLE;
  try {
    const parsed = trimmed.split(',').map(s => {
      const t = s.trim();
      if (t.toLowerCase() === 'infinity') return Infinity;
      const n = parseFloat(t);
      return isNaN(n) ? Infinity : n;
    });
    if (parsed.length === 0) return DEFAULT_EDGE_COST_TABLE;
    return parsed;
  } catch {
    return DEFAULT_EDGE_COST_TABLE;
  }
}

// ─── Rule 6: Edge age penalty helpers ─────────────────────────────────────────

/**
 * Extract the creation timestamp (Unix ms) from a canvas node.
 * Handles Date objects, ISO strings, and numeric timestamps.
 */
export function extractNodeCreatedAt(node: unknown): number | undefined {
  if (!node || typeof node !== 'object') return undefined;
  const n = node as Record<string, unknown>;
  const raw = n.createdAt;
  if (raw instanceof Date) return raw.getTime();
  if (typeof raw === 'string') {
    const d = new Date(raw);
    return isNaN(d.getTime()) ? undefined : d.getTime();
  }
  if (typeof raw === 'number') return raw;
  return undefined;
}

/**
 * Extract searchable text from a canvas node for similarity computation.
 * Reads label and text from both top-level fields and nested data.
 */
export function extractNodeTextForSim(node: unknown): string {
  if (!node || typeof node !== 'object') return '';
  const n = node as Record<string, unknown>;
  const data = n.data as Record<string, unknown> | undefined;
  return [
    typeof n.label === 'string' ? n.label : '',
    typeof n.text === 'string' ? n.text : '',
    data && typeof data.label === 'string' ? data.label : '',
    data && typeof data.text === 'string' ? data.text : '',
  ]
    .filter(Boolean)
    .join(' ')
    .trim();
}

/**
 * Bag-of-words cosine similarity between two text strings.
 *
 * Provides a lightweight similarity signal without requiring embedding API calls.
 * Returns 0 for empty strings; 1.0 for identical strings.
 *
 * Used by Rule 6 to allow semantically similar cross-age-gap edges (sim ≥ EDGE_AGE_SIM_OVERRIDE).
 */
export function textCosineSim(a: string, b: string): number {
  const tokenize = (s: string): string[] => s.toLowerCase().split(/\W+/).filter(Boolean);
  const aToks = tokenize(a);
  const bToks = tokenize(b);
  if (!aToks.length || !bToks.length) return 0;

  const aMap = new Map<string, number>();
  const bMap = new Map<string, number>();
  for (const t of aToks) aMap.set(t, (aMap.get(t) ?? 0) + 1);
  for (const t of bToks) bMap.set(t, (bMap.get(t) ?? 0) + 1);

  const vocab = new Set([...aMap.keys(), ...bMap.keys()]);
  let dot = 0,
    aNorm = 0,
    bNorm = 0;
  for (const t of vocab) {
    const av = aMap.get(t) ?? 0;
    const bv = bMap.get(t) ?? 0;
    dot += av * bv;
    aNorm += av * av;
    bNorm += bv * bv;
  }
  if (aNorm === 0 || bNorm === 0) return 0;
  return dot / (Math.sqrt(aNorm) * Math.sqrt(bNorm));
}

/**
 * BFS shortest-path distance between two node IDs in an undirected adjacency map.
 * Returns Infinity when no path exists.
 */
export function bfsDistance(srcId: string, tgtId: string, adj: Map<string, Set<string>>): number {
  if (srcId === tgtId) return 0;
  if (adj.get(srcId)?.has(tgtId)) return 1;

  const visited = new Set<string>([srcId]);
  const queue: [string, number][] = [[srcId, 0]];

  while (queue.length) {
    const [curr, dist] = queue.shift()!;
    for (const neighbor of adj.get(curr) ?? []) {
      if (neighbor === tgtId) return dist + 1;
      if (!visited.has(neighbor)) {
        visited.add(neighbor);
        queue.push([neighbor, dist + 1]);
      }
    }
  }
  return Infinity;
}

// ─── Normalizer options ────────────────────────────────────────────────────────

export interface NormalizeOptions {
  /**
   * Piecewise cost table: index = current node degree (in+out), value = cost.
   * When value === Infinity (or index >= length), the edge addition is blocked (dropped).
   * Default: DEFAULT_EDGE_COST_TABLE → degrees 0-6 allowed, 7+ blocked.
   * Build from env var via parseEdgeCostTable().
   */
  edgeCostTable?: readonly number[];

  /**
   * Age threshold in minutes (Rule 6).
   * Nodes with createdAt older than this are considered "old" for penalty purposes.
   * Default: 10 (minutes). Set via EDGE_AGE_THRESHOLD_MIN env var.
   */
  ageThresholdMin?: number;

  /**
   * Bag-of-words cosine similarity override threshold (Rule 6).
   * If source-target text similarity >= this value, the age penalty is waived
   * (semantically similar nodes may be connected even across age/distance constraints).
   * Default: 0.85. Set via EDGE_AGE_SIM_OVERRIDE env var.
   */
  ageSimilarityOverride?: number;
}

/**
 * Normalise a raw StructuringResult for cross-array consistency.
 *
 * @param result        - Raw result returned by the LLM provider
 * @param existingNodes - Current canvas nodes (used for id lookups + age/sim checks)
 * @param existingEdges - Current canvas edges (used for modification id lookups + degree/distance)
 * @param logger        - Optional NestJS Logger for diagnostics
 * @param sessionId     - Optional session tag for log lines
 * @param options       - Optional normalizer options (degree table, age threshold, sim override)
 */
export function normalizeStructuringResult(
  result: StructuringResult,
  existingNodes: unknown[],
  existingEdges: unknown[],
  logger?: Logger,
  sessionId?: string,
  options?: NormalizeOptions,
): StructuringResult {
  const tag = sessionId ? `[${sessionId}] Normalizer:` : 'Normalizer:';

  // ── Build existing id sets ────────────────────────────────────────────────
  const existingNodeIds = new Set<string>(
    (existingNodes as { id?: unknown }[])
      .map(n => (typeof n.id === 'string' ? n.id : undefined))
      .filter((id): id is string => id !== undefined),
  );
  const existingEdgeIds = new Set<string>(
    (existingEdges as { id?: unknown }[])
      .map(e => (typeof e.id === 'string' ? e.id : undefined))
      .filter((id): id is string => id !== undefined),
  );

  // ── Rule 1: deduplicate additions — keep last ─────────────────────────────
  const additionMap = new Map<string, Addition>();
  for (const addition of result.additions) {
    if (additionMap.has(addition.id)) {
      logger?.warn(`${tag} duplicate addition id=${addition.id} — keeping last`);
    }
    additionMap.set(addition.id, addition);
  }

  // ── Rule 2: removals win ──────────────────────────────────────────────────
  const removalSet = new Set(result.removals);

  for (const id of [...additionMap.keys()]) {
    if (removalSet.has(id)) {
      logger?.warn(
        `${tag} id=${id} in both removals and additions — removals win, dropping addition`,
      );
      additionMap.delete(id);
    }
  }

  const cleanedModifications: Modification[] = result.modifications.filter(m => {
    if (removalSet.has(m.id)) {
      logger?.warn(
        `${tag} id=${m.id} in both removals and modifications — removals win, dropping modification`,
      );
      return false;
    }
    return true;
  });

  // ── Rule 3: edge source/target existence ─────────────────────────────────
  // Node ids that will be on the canvas after applying this result
  const addedNodeIds = new Set<string>(
    [...additionMap.values()].filter(a => a.type === 'node').map(a => a.id),
  );
  const allKnownNodeIds = new Set<string>([...existingNodeIds, ...addedNodeIds]);

  const validAdditions: Addition[] = [...additionMap.values()].filter(addition => {
    if (addition.type !== 'edge') return true;

    const data = addition.data as Record<string, unknown>;
    const source = typeof data.source === 'string' ? data.source : undefined;
    const target = typeof data.target === 'string' ? data.target : undefined;

    if (!source || !target) {
      logger?.warn(`${tag} edge id=${addition.id} missing source/target — dropped`);
      return false;
    }
    if (!allKnownNodeIds.has(source)) {
      logger?.warn(`${tag} edge id=${addition.id} unknown source=${source} — dropped`);
      return false;
    }
    if (!allKnownNodeIds.has(target)) {
      logger?.warn(`${tag} edge id=${addition.id} unknown target=${target} — dropped`);
      return false;
    }
    return true;
  });

  // ── Rule 4: modifications for unknown ids ────────────────────────────────
  const validModifications: Modification[] = cleanedModifications.filter(m => {
    if (existingNodeIds.has(m.id) || existingEdgeIds.has(m.id)) return true;
    logger?.warn(`${tag} modification for unknown id=${m.id} — dropped`);
    return false;
  });

  // ── Rule 5: Edge degree penalty (#1145) ───────────────────────────────────
  // Build degree map from existing edges; then process edge additions sequentially
  // so that each accepted edge updates the map before the next one is evaluated.
  // Edges whose source or target would reach the block threshold are dropped.
  const costTable = options?.edgeCostTable ?? DEFAULT_EDGE_COST_TABLE;

  /** in-degree and out-degree per node id */
  const degMap = new Map<string, { in: number; out: number }>();

  const getOrInitDeg = (id: string): { in: number; out: number } => {
    if (!degMap.has(id)) degMap.set(id, { in: 0, out: 0 });
    return degMap.get(id)!;
  };

  // Seed degree map from existing edges on the canvas
  for (const e of existingEdges) {
    const edge = e as Record<string, unknown>;
    // Edges may store source/target at top level or nested under data
    const data = (edge.data as Record<string, unknown> | undefined) ?? {};
    const src =
      typeof edge.source === 'string'
        ? edge.source
        : typeof data.source === 'string'
          ? data.source
          : undefined;
    const tgt =
      typeof edge.target === 'string'
        ? edge.target
        : typeof data.target === 'string'
          ? data.target
          : undefined;

    if (src) getOrInitDeg(src).out += 1;
    if (tgt) getOrInitDeg(tgt).in += 1;
  }

  const degPenaltyFiltered: Addition[] = [];
  for (const addition of validAdditions) {
    if (addition.type !== 'edge') {
      degPenaltyFiltered.push(addition);
      continue;
    }

    const data = addition.data as Record<string, unknown>;
    const source = typeof data.source === 'string' ? data.source : undefined;
    const target = typeof data.target === 'string' ? data.target : undefined;

    // Should not happen (Rule 3 already dropped these), but guard anyway
    if (!source || !target) {
      degPenaltyFiltered.push(addition);
      continue;
    }

    const srcDeg = getOrInitDeg(source);
    const tgtDeg = getOrInitDeg(target);
    const srcTotal = srcDeg.in + srcDeg.out;
    const tgtTotal = tgtDeg.in + tgtDeg.out;
    const srcCost = edgeDegCost(srcTotal, costTable);
    const tgtCost = edgeDegCost(tgtTotal, costTable);

    if (!isFinite(srcCost)) {
      logger?.warn(
        `${tag} edge id=${addition.id} blocked — source=${source} degree=${srcTotal} exceeds hub limit`,
      );
      continue;
    }
    if (!isFinite(tgtCost)) {
      logger?.warn(
        `${tag} edge id=${addition.id} blocked — target=${target} degree=${tgtTotal} exceeds hub limit`,
      );
      continue;
    }

    // Accepted — update degree map so subsequent edges see the new degree
    srcDeg.out += 1;
    tgtDeg.in += 1;
    degPenaltyFiltered.push(addition);
  }

  // ── Rule 6: Edge age penalty (#1146) ─────────────────────────────────────
  // Block edges where either endpoint is "old" (createdAt > ageThresholdMin minutes ago)
  // AND the two endpoints are graph-distant (shortest path in existing edges >= 2).
  // Exception: allow when bag-of-words cosine similarity >= ageSimilarityOverride.
  const ageThresholdMs = (options?.ageThresholdMin ?? 10) * 60_000;
  const ageSimilarityOverride = options?.ageSimilarityOverride ?? 0.85;
  const nowMs = Date.now();

  // Build node map for O(1) lookup
  const existingNodeMap = new Map<string, unknown>();
  for (const n of existingNodes) {
    const id = (n as Record<string, unknown>).id;
    if (typeof id === 'string') existingNodeMap.set(id, n);
  }

  // Build undirected adjacency map from existing edges for BFS distance
  const adj = new Map<string, Set<string>>();
  const addAdj = (a: string, b: string): void => {
    if (!adj.has(a)) adj.set(a, new Set());
    if (!adj.has(b)) adj.set(b, new Set());
    adj.get(a)!.add(b);
    adj.get(b)!.add(a);
  };
  for (const e of existingEdges) {
    const edge = e as Record<string, unknown>;
    const data = (edge.data as Record<string, unknown> | undefined) ?? {};
    const src =
      typeof edge.source === 'string'
        ? edge.source
        : typeof data.source === 'string'
          ? (data.source as string)
          : null;
    const tgt =
      typeof edge.target === 'string'
        ? edge.target
        : typeof data.target === 'string'
          ? (data.target as string)
          : null;
    if (src && tgt) addAdj(src, tgt);
  }

  const agePenaltyFiltered: Addition[] = [];
  for (const addition of degPenaltyFiltered) {
    if (addition.type !== 'edge') {
      agePenaltyFiltered.push(addition);
      continue;
    }

    const data = addition.data as Record<string, unknown>;
    const source = typeof data.source === 'string' ? data.source : undefined;
    const target = typeof data.target === 'string' ? data.target : undefined;

    if (!source || !target) {
      agePenaltyFiltered.push(addition);
      continue;
    }

    const srcNode = existingNodeMap.get(source);
    const tgtNode = existingNodeMap.get(target);

    // Check if either endpoint is "old" — new nodes (not in existingNodes) are treated as fresh
    const srcCreatedAt = extractNodeCreatedAt(srcNode);
    const tgtCreatedAt = extractNodeCreatedAt(tgtNode);
    const srcIsOld = srcCreatedAt !== undefined && nowMs - srcCreatedAt > ageThresholdMs;
    const tgtIsOld = tgtCreatedAt !== undefined && nowMs - tgtCreatedAt > ageThresholdMs;

    if (!srcIsOld && !tgtIsOld) {
      // Neither endpoint is old — no age penalty applies
      agePenaltyFiltered.push(addition);
      continue;
    }

    // At least one endpoint is old — check graph distance in existing edge graph
    const dist = bfsDistance(source, target, adj);
    if (dist < 2) {
      // Direct neighbours (distance 0 or 1) — proximity justifies the connection
      agePenaltyFiltered.push(addition);
      continue;
    }

    // Old + far apart: check similarity override before blocking
    const srcText = extractNodeTextForSim(srcNode) || source;
    const tgtText = extractNodeTextForSim(tgtNode) || target;
    const sim = textCosineSim(srcText, tgtText);

    if (sim >= ageSimilarityOverride) {
      // High semantic similarity — allow despite age/distance constraints
      logger?.warn(
        `${tag} edge id=${addition.id} age-penalty waived — sim=${sim.toFixed(3)}>=${ageSimilarityOverride}`,
      );
      agePenaltyFiltered.push(addition);
      continue;
    }

    // Block: old node + distant + low similarity
    logger?.warn(
      `${tag} edge id=${addition.id} blocked — age penalty: ` +
        `source=${source}(old=${srcIsOld}), target=${target}(old=${tgtIsOld}), ` +
        `dist=${dist === Infinity ? '∞' : dist}, sim=${sim.toFixed(3)}<${ageSimilarityOverride}`,
    );
  }

  return {
    ...result,
    additions: agePenaltyFiltered,
    modifications: validModifications,
    removals: result.removals,
  };
}
