/**
 * Edge age penalty tests (#1146)
 *
 * Covers Rule 6 of normalizeStructuringResult:
 *
 * Helpers:
 *   - extractNodeCreatedAt: Date / ISO string / number / missing
 *   - extractNodeTextForSim: label + text from top-level and data fields
 *   - textCosineSim: bag-of-words cosine similarity
 *   - bfsDistance: BFS shortest path in undirected adjacency map
 *
 * Rule 6 logic:
 *   - No-op when neither endpoint is old (< ageThresholdMin)
 *   - No-op when endpoint is new (not in existingNodes → no createdAt)
 *   - Blocks when either endpoint is old AND graph distance >= 2
 *   - Allows when either endpoint is old but graph distance == 1 (direct neighbor)
 *   - Sim override: blocks are waived when text similarity >= ageSimilarityOverride
 *   - Node additions are never affected by age penalty
 *   - Runs AFTER Rule 5 (degree penalty): degree-blocked edges never reach Rule 6
 */

import {
  normalizeStructuringResult,
  extractNodeCreatedAt,
  extractNodeTextForSim,
  textCosineSim,
  bfsDistance,
} from '../structuring-normalizer';
import { StructuringResult } from '../structuring-strategy.interface';

// ─── Helpers ──────────────────────────────────────────────────────────────────

const NOW = Date.now();
const OLD_MS = NOW - 15 * 60_000; // 15 min ago → old with default 10-min threshold
const NEW_MS = NOW - 3 * 60_000; // 3 min ago → fresh

const baseResult = (): StructuringResult => ({
  additions: [],
  modifications: [],
  removals: [],
  detectedStrategy: 'hybrid',
});

const nodeAdd = (id: string) => ({ id, type: 'node' as const, data: { label: id } });
const edgeAdd = (id: string, source: string, target): string => ({
  id,
  type: 'edge' as const,
  data: { source, target },
});

/** Existing canvas node with createdAt timestamp. */
const existingNode = (id: string, createdAt?: number, label?): string => ({
  id,
  label: label ?? id,
  text: label ?? id,
  createdAt,
});

/** Existing canvas edge (top-level source/target). */
const existingEdge = (source: string, target): string => ({ source, target });

// ─── extractNodeCreatedAt ──────────────────────────────────────────────────────

describe('extractNodeCreatedAt', () => {
  it('extracts numeric timestamp', () => {
    expect(extractNodeCreatedAt({ createdAt: 1000 })).toBe(1000);
  });

  it('extracts Date object', () => {
    const d = new Date(5000);
    expect(extractNodeCreatedAt({ createdAt: d })).toBe(5000);
  });

  it('extracts ISO string', () => {
    const ts = new Date(9000).toISOString();
    expect(extractNodeCreatedAt({ createdAt: ts })).toBe(9000);
  });

  it('returns undefined for missing createdAt', () => {
    expect(extractNodeCreatedAt({ id: 'n1' })).toBeUndefined();
  });

  it('returns undefined for null/non-object', () => {
    expect(extractNodeCreatedAt(null)).toBeUndefined();
    expect(extractNodeCreatedAt('string')).toBeUndefined();
  });

  it('returns undefined for invalid ISO string', () => {
    expect(extractNodeCreatedAt({ createdAt: 'not-a-date' })).toBeUndefined();
  });
});

// ─── extractNodeTextForSim ─────────────────────────────────────────────────────

describe('extractNodeTextForSim', () => {
  it('reads top-level label and text', () => {
    const text = extractNodeTextForSim({ label: 'Alpha', text: 'Beta' });
    expect(text).toContain('Alpha');
    expect(text).toContain('Beta');
  });

  it('reads nested data.label and data.text', () => {
    const text = extractNodeTextForSim({ data: { label: 'Gamma', text: 'Delta' } });
    expect(text).toContain('Gamma');
    expect(text).toContain('Delta');
  });

  it('returns empty string for empty node', () => {
    expect(extractNodeTextForSim({})).toBe('');
    expect(extractNodeTextForSim(null)).toBe('');
  });
});

// ─── textCosineSim ─────────────────────────────────────────────────────────────

describe('textCosineSim', () => {
  it('returns 1.0 for identical strings', () => {
    expect(textCosineSim('hello world', 'hello world')).toBeCloseTo(1.0);
  });

  it('returns 0 for completely different strings', () => {
    expect(textCosineSim('alpha beta', 'gamma delta')).toBe(0);
  });

  it('returns 0 for empty strings', () => {
    expect(textCosineSim('', 'hello')).toBe(0);
    expect(textCosineSim('hello', '')).toBe(0);
  });

  it('returns partial similarity for overlapping tokens', () => {
    const sim = textCosineSim('project alpha budget', 'project beta schedule');
    expect(sim).toBeGreaterThan(0);
    expect(sim).toBeLessThan(1);
  });

  it('is case-insensitive', () => {
    expect(textCosineSim('Alpha', 'alpha')).toBeCloseTo(1.0);
  });
});

// ─── bfsDistance ──────────────────────────────────────────────────────────────

describe('bfsDistance', () => {
  it('returns 0 for same node', () => {
    const adj = new Map<string, Set<string>>();
    expect(bfsDistance('n1', 'n1', adj)).toBe(0);
  });

  it('returns 1 for direct neighbors', () => {
    const adj = new Map([
      ['n1', new Set(['n2'])],
      ['n2', new Set(['n1'])],
    ]);
    expect(bfsDistance('n1', 'n2', adj)).toBe(1);
  });

  it('returns 2 for two-hop path', () => {
    const adj = new Map([
      ['n1', new Set(['n2'])],
      ['n2', new Set(['n1', 'n3'])],
      ['n3', new Set(['n2'])],
    ]);
    expect(bfsDistance('n1', 'n3', adj)).toBe(2);
  });

  it('returns Infinity when no path exists', () => {
    const adj = new Map([
      ['n1', new Set<string>()],
      ['n2', new Set<string>()],
    ]);
    expect(bfsDistance('n1', 'n2', adj)).toBe(Infinity);
  });

  it('returns Infinity for unknown source', () => {
    const adj = new Map<string, Set<string>>();
    expect(bfsDistance('ghost', 'n2', adj)).toBe(Infinity);
  });
});

// ─── Rule 6: normalizeStructuringResult age penalty ───────────────────────────

describe('normalizeStructuringResult — Rule 6: Edge age penalty (#1146)', () => {
  const OPT = { ageThresholdMin: 10, ageSimilarityOverride: 0.85 };

  // ── no-op paths ────────────────────────────────────────────────────────────

  describe('no-op: neither endpoint is old', () => {
    it('allows edge when both nodes are fresh (< threshold)', () => {
      const result = {
        ...baseResult(),
        additions: [nodeAdd('n1'), nodeAdd('n2'), edgeAdd('e1', 'n1', 'n2')],
      };
      const nodes = [existingNode('n1', NEW_MS), existingNode('n2', NEW_MS)];
      const out = normalizeStructuringResult(result, nodes, [], undefined, undefined, OPT);
      expect(out.additions.filter(a => a.type === 'edge')).toHaveLength(1);
    });

    it('allows edge when endpoints have no createdAt (new nodes)', () => {
      const result = {
        ...baseResult(),
        additions: [nodeAdd('n1'), nodeAdd('n2'), edgeAdd('e1', 'n1', 'n2')],
      };
      // No createdAt on existing nodes → treated as fresh
      const nodes = [{ id: 'n1' }, { id: 'n2' }];
      const out = normalizeStructuringResult(result, nodes, [], undefined, undefined, OPT);
      expect(out.additions.filter(a => a.type === 'edge')).toHaveLength(1);
    });

    it('allows edge when endpoint is not in existingNodes (brand-new node)', () => {
      // n1 and n2 are both new additions — not in existingNodes → no age info
      const result = {
        ...baseResult(),
        additions: [nodeAdd('n1'), nodeAdd('n2'), edgeAdd('e1', 'n1', 'n2')],
      };
      const out = normalizeStructuringResult(result, [], [], undefined, undefined, OPT);
      expect(out.additions.filter(a => a.type === 'edge')).toHaveLength(1);
    });
  });

  // ── blocked: old + distant ─────────────────────────────────────────────────

  describe('blocked: old endpoint + graph distance >= 2', () => {
    it('blocks edge when source is old and nodes are not connected', () => {
      const result = {
        ...baseResult(),
        additions: [nodeAdd('n1'), nodeAdd('n2'), edgeAdd('e1', 'n1', 'n2')],
      };
      // n1 is old, no existing edges → distance = Infinity → block
      const nodes = [
        existingNode('n1', OLD_MS, 'project alpha'),
        existingNode('n2', NEW_MS, 'design beta'),
      ];
      const out = normalizeStructuringResult(result, nodes, [], undefined, undefined, OPT);
      expect(out.additions.filter(a => a.type === 'edge')).toHaveLength(0);
    });

    it('blocks edge when target is old and nodes are far apart (2 hops)', () => {
      // existing graph: n1 — nMid — n2 (distance 2)
      const exEdges = [existingEdge('n1', 'nMid'), existingEdge('nMid', 'n2')];
      const result = {
        ...baseResult(),
        additions: [
          nodeAdd('n1'),
          nodeAdd('n2'),
          edgeAdd('e-new', 'n1', 'n2'), // shortcut — distance = 2 → blocked
        ],
      };
      const nodes = [
        existingNode('n1', NEW_MS, 'project'),
        existingNode('n2', OLD_MS, 'other topic'),
        existingNode('nMid', NEW_MS, 'middle'),
      ];
      const out = normalizeStructuringResult(result, nodes, exEdges, undefined, undefined, OPT);
      expect(out.additions.filter(a => a.type === 'edge')).toHaveLength(0);
    });
  });

  // ── allowed: old + direct neighbor ────────────────────────────────────────

  describe('allowed: old endpoint but graph distance == 1 (direct neighbor)', () => {
    it('allows edge when nodes already share a direct edge (distance 1)', () => {
      // Existing direct edge n1 → n2 already present
      const exEdges = [existingEdge('n1', 'n2')];
      const result = {
        ...baseResult(),
        additions: [
          nodeAdd('n1'),
          nodeAdd('n2'),
          edgeAdd('e-extra', 'n1', 'n2'), // parallel edge — but distance = 1 → allowed
        ],
      };
      const nodes = [existingNode('n1', OLD_MS, 'topic'), existingNode('n2', OLD_MS, 'other')];
      const out = normalizeStructuringResult(result, nodes, exEdges, undefined, undefined, OPT);
      expect(out.additions.filter(a => a.type === 'edge')).toHaveLength(1);
    });
  });

  // ── sim override ──────────────────────────────────────────────────────────

  describe('similarity override waives the age penalty', () => {
    it('allows edge when text similarity >= ageSimilarityOverride', () => {
      const result = {
        ...baseResult(),
        additions: [nodeAdd('n1'), nodeAdd('n2'), edgeAdd('e1', 'n1', 'n2')],
      };
      // Very similar labels — textCosineSim will be 1.0
      const nodes = [
        existingNode('n1', OLD_MS, 'project alpha budget'),
        existingNode('n2', NEW_MS, 'project alpha budget'),
      ];
      const out = normalizeStructuringResult(result, nodes, [], undefined, undefined, OPT);
      expect(out.additions.filter(a => a.type === 'edge')).toHaveLength(1);
    });

    it('blocks edge when similarity is below override threshold', () => {
      const result = {
        ...baseResult(),
        additions: [nodeAdd('n1'), nodeAdd('n2'), edgeAdd('e1', 'n1', 'n2')],
      };
      // Completely different labels → sim = 0 < 0.85
      const nodes = [existingNode('n1', OLD_MS, 'alpha'), existingNode('n2', NEW_MS, 'zeta omega')];
      const out = normalizeStructuringResult(result, nodes, [], undefined, undefined, OPT);
      expect(out.additions.filter(a => a.type === 'edge')).toHaveLength(0);
    });

    it('respects custom ageSimilarityOverride threshold', () => {
      const result = {
        ...baseResult(),
        additions: [nodeAdd('n1'), nodeAdd('n2'), edgeAdd('e1', 'n1', 'n2')],
      };
      // Partial overlap → sim > 0 but < 0.85; with override=0 it should pass
      const nodes = [
        existingNode('n1', OLD_MS, 'shared topic alpha'),
        existingNode('n2', NEW_MS, 'shared topic beta'),
      ];
      const optLowOverride = { ageThresholdMin: 10, ageSimilarityOverride: 0.0 };
      const out = normalizeStructuringResult(
        result,
        nodes,
        [],
        undefined,
        undefined,
        optLowOverride,
      );
      expect(out.additions.filter(a => a.type === 'edge')).toHaveLength(1);
    });
  });

  // ── node additions unaffected ──────────────────────────────────────────────

  describe('node additions are never affected by age penalty', () => {
    it('keeps node additions even when edge is blocked', () => {
      const result = {
        ...baseResult(),
        additions: [nodeAdd('n1'), nodeAdd('n2'), edgeAdd('e1', 'n1', 'n2')],
      };
      const nodes = [existingNode('n1', OLD_MS, 'alpha'), existingNode('n2', NEW_MS, 'zeta')];
      const out = normalizeStructuringResult(result, nodes, [], undefined, undefined, OPT);
      expect(out.additions.filter(a => a.type === 'node')).toHaveLength(2);
      expect(out.additions.filter(a => a.type === 'edge')).toHaveLength(0);
    });
  });

  // ── interaction with Rule 5 ────────────────────────────────────────────────

  describe('Rule 6 runs after Rule 5 (degree penalty)', () => {
    it('degree-blocked edges never reach Rule 6 age check', () => {
      // n1 has degree 7 (Rule 5 blocks the new edge before Rule 6 can see it)
      const exEdges = Array.from({ length: 7 }, (_, i) => existingEdge(`src${i}`, 'n1'));
      const result = {
        ...baseResult(),
        additions: [
          nodeAdd('n1'),
          nodeAdd('n2'),
          // This edge would also fail age check, but Rule 5 blocks it first
          edgeAdd('e1', 'n2', 'n1'),
        ],
      };
      const nodes = [
        existingNode('n1', NEW_MS, 'topic'), // NOT old → age check would pass anyway
        existingNode('n2', NEW_MS, 'other'),
        ...Array.from({ length: 7 }, (_, i) => existingNode(`src${i}`, NEW_MS)),
      ];
      const out = normalizeStructuringResult(result, nodes, exEdges, undefined, undefined, OPT);
      // Rule 5 blocks it (degree 7 on n1)
      expect(out.additions.filter(a => a.type === 'edge')).toHaveLength(0);
    });
  });

  // ── default options ────────────────────────────────────────────────────────

  describe('default options (no NormalizeOptions passed)', () => {
    it('uses ageThresholdMin=10 and ageSimilarityOverride=0.85 by default', () => {
      const result = {
        ...baseResult(),
        additions: [nodeAdd('n1'), nodeAdd('n2'), edgeAdd('e1', 'n1', 'n2')],
      };
      const nodes = [existingNode('n1', OLD_MS, 'alpha'), existingNode('n2', NEW_MS, 'zeta')];
      // No options → defaults apply → age penalty active → should block
      const out = normalizeStructuringResult(result, nodes, []);
      expect(out.additions.filter(a => a.type === 'edge')).toHaveLength(0);
    });
  });
});
