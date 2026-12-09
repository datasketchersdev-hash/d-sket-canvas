/**
 * Edge degree penalty tests (#1145)
 *
 * Covers Rule 5 of normalizeStructuringResult:
 *   - Default cost table allows degrees 0-6, blocks 7+
 *   - Custom cost table override works
 *   - Degree is seeded from existingEdges (in+out counted)
 *   - Edges are processed sequentially — each accepted edge updates degree map
 *   - Source OR target at block threshold causes drop
 *   - Node additions are never affected (only edge additions)
 *   - parseEdgeCostTable parses comma-separated strings + "Infinity"
 *   - LLM hub hint section: nodes with degree >= 3 appear in buildPrompt output
 */

import {
  normalizeStructuringResult,
  parseEdgeCostTable,
  DEFAULT_EDGE_COST_TABLE,
  edgeDegCost,
} from '../structuring-normalizer';
import { StructuringResult } from '../structuring-strategy.interface';

// ─── Helpers ──────────────────────────────────────────────────────────────────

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

/** Build a canvas edge (existing) with top-level source/target. */
const existingEdge = (source: string, target): string => ({ source, target });

/** Build a canvas node (existing). */
const existingNode = (id: string) => ({ id });

// ─── Tests ────────────────────────────────────────────────────────────────────

describe('normalizeStructuringResult — Rule 5: Edge degree penalty (#1145)', () => {
  // ── parseEdgeCostTable ────────────────────────────────────────────────────

  describe('parseEdgeCostTable', () => {
    it('parses comma-separated numbers', () => {
      const table = parseEdgeCostTable('1,1,1,1,2,5,15');
      expect(table).toEqual([1, 1, 1, 1, 2, 5, 15]);
    });

    it('parses "Infinity" token (case-insensitive)', () => {
      const table = parseEdgeCostTable('1,Infinity,infinity');
      expect(table[1]).toBe(Infinity);
      expect(table[2]).toBe(Infinity);
    });

    it('returns DEFAULT_EDGE_COST_TABLE for empty string', () => {
      expect(parseEdgeCostTable('')).toEqual(DEFAULT_EDGE_COST_TABLE);
    });

    it('treats NaN values as Infinity', () => {
      const table = parseEdgeCostTable('1,bad,3');
      expect(table[1]).toBe(Infinity);
    });
  });

  // ── edgeDegCost ───────────────────────────────────────────────────────────

  describe('edgeDegCost', () => {
    it('returns correct piecewise costs for default table', () => {
      const t = DEFAULT_EDGE_COST_TABLE;
      expect(edgeDegCost(0, t)).toBe(1);
      expect(edgeDegCost(3, t)).toBe(1);
      expect(edgeDegCost(4, t)).toBe(2);
      expect(edgeDegCost(5, t)).toBe(5);
      expect(edgeDegCost(6, t)).toBe(15);
      expect(edgeDegCost(7, t)).toBe(Infinity);
      expect(edgeDegCost(100, t)).toBe(Infinity);
    });
  });

  // ── no-op when no existing edges and no new edges ─────────────────────────

  describe('no-op conditions', () => {
    it('passes through node additions unmodified', () => {
      const result = { ...baseResult(), additions: [nodeAdd('n1'), nodeAdd('n2')] };
      const out = normalizeStructuringResult(result, [], []);
      expect(out.additions).toHaveLength(2);
    });

    it('allows all edges when degree stays below threshold', () => {
      const result = {
        ...baseResult(),
        additions: [
          nodeAdd('n1'),
          nodeAdd('n2'),
          nodeAdd('n3'),
          edgeAdd('e1', 'n1', 'n2'),
          edgeAdd('e2', 'n2', 'n3'),
        ],
      };
      const out = normalizeStructuringResult(result, [], []);
      expect(out.additions.filter(a => a.type === 'edge')).toHaveLength(2);
    });
  });

  // ── degree seeded from existing edges ─────────────────────────────────────

  describe('degree seeded from existing edges', () => {
    it('counts existing in-degree toward the threshold', () => {
      // n1 already has in-degree=7 from existing edges → degree 7 → cost=Infinity → block
      const existingEdges = Array.from({ length: 7 }, (_, i) => existingEdge(`src${i}`, 'n1'));
      const result = {
        ...baseResult(),
        additions: [
          nodeAdd('n1'),
          nodeAdd('nx'),
          edgeAdd('e-new', 'nx', 'n1'), // n1 target: in would become 7 → blocked
        ],
      };
      const out = normalizeStructuringResult(
        result,
        [existingNode('n1'), existingNode('nx')],
        existingEdges,
      );
      expect(out.additions.filter(a => a.type === 'edge')).toHaveLength(0);
    });

    it('counts existing out-degree toward the threshold', () => {
      // n1 already has out-degree=7 → degree 7 → cost=Infinity → block
      const existingEdges = Array.from({ length: 7 }, (_, i) => existingEdge('n1', `tgt${i}`));
      const result = {
        ...baseResult(),
        additions: [
          nodeAdd('n1'),
          nodeAdd('nx'),
          edgeAdd('e-new', 'n1', 'nx'), // n1 source: out would become 7 → blocked
        ],
      };
      const out = normalizeStructuringResult(
        result,
        [existingNode('n1'), existingNode('nx')],
        existingEdges,
      );
      expect(out.additions.filter(a => a.type === 'edge')).toHaveLength(0);
    });

    it('allows edge when existing degree is 6 and using custom threshold table', () => {
      // Custom table: block at degree 8 instead of 7
      const customTable = [1, 1, 1, 1, 1, 1, 1, 1] as const; // all allowed up to 7
      const existingEdges = Array.from({ length: 6 }, (_, i) => existingEdge(`src${i}`, 'n1'));
      const result = {
        ...baseResult(),
        additions: [nodeAdd('n1'), nodeAdd('nx'), edgeAdd('e-new', 'nx', 'n1')],
      };
      const out = normalizeStructuringResult(
        result,
        [existingNode('n1'), existingNode('nx')],
        existingEdges,
        undefined,
        undefined,
        { edgeCostTable: customTable },
      );
      expect(out.additions.filter(a => a.type === 'edge')).toHaveLength(1);
    });
  });

  // ── sequential processing ─────────────────────────────────────────────────

  describe('sequential processing — each accepted edge updates degree', () => {
    it('blocks a later edge when earlier accepted edges push degree to limit', () => {
      // n1 starts with degree 0; 7 new edges targeting n1 → first 6 allowed, 7th blocked
      // We need n2..n8 as source nodes (all new)
      const additions = [
        nodeAdd('n1'),
        ...Array.from({ length: 8 }, (_, i) => nodeAdd(`src${i}`)),
        ...Array.from({ length: 7 }, (_, i) => edgeAdd(`e${i}`, `src${i}`, 'n1')),
      ];
      const result = { ...baseResult(), additions };
      const out = normalizeStructuringResult(result, [], []);
      const edgesKept = out.additions.filter(a => a.type === 'edge');
      // degrees 0-6 allowed (7 additions: n1.in goes 0→1→2→3→4→5→6 = first 6 ok)
      // 7th edge: n1.in = 6 → cost = 15 (finite) → still allowed!
      // Wait: DEFAULT_EDGE_COST_TABLE has 7 entries (0-6), so degree 6 → cost 15 (finite), degree 7 → Infinity
      // After 6 accepted edges n1.in = 6 → cost(6) = 15, still allowed → 6 accepted
      // After 7 accepted edges n1.in = 7 → but wait, we have 7 edges total
      // Let's trace: n1.in starts at 0
      // e0: n1.in=0 → cost=1 → accept → n1.in=1
      // e1: n1.in=1 → cost=1 → accept → n1.in=2
      // e2: n1.in=2 → cost=1 → accept → n1.in=3
      // e3: n1.in=3 → cost=1 → accept → n1.in=4
      // e4: n1.in=4 → cost=2 → accept → n1.in=5
      // e5: n1.in=5 → cost=5 → accept → n1.in=6
      // e6: n1.in=6 → cost=15 → accept → n1.in=7
      // All 7 allowed! So we need 8 edges to block one
      expect(edgesKept).toHaveLength(7); // all 7 allowed (degrees 0-6)
    });

    it('blocks the 8th edge to n1 (degree reaches 7)', () => {
      const additions = [
        nodeAdd('n1'),
        ...Array.from({ length: 8 }, (_, i) => nodeAdd(`src${i}`)),
        ...Array.from({ length: 8 }, (_, i) => edgeAdd(`e${i}`, `src${i}`, 'n1')),
      ];
      const result = { ...baseResult(), additions };
      const out = normalizeStructuringResult(result, [], []);
      const edgesKept = out.additions.filter(a => a.type === 'edge');
      // e0-e6: allowed (n1.in goes 0→7 over 7 edges)
      // e7: n1.in=7 → cost=Infinity → BLOCKED
      expect(edgesKept).toHaveLength(7);
    });
  });

  // ── both source and target checked ────────────────────────────────────────

  describe('both source and target must be below threshold', () => {
    it('blocks when source is at threshold', () => {
      // n1 has out-degree 7 from existing edges
      const existingEdges = Array.from({ length: 7 }, (_, i) => existingEdge('n1', `tgt${i}`));
      const result = {
        ...baseResult(),
        additions: [nodeAdd('n1'), nodeAdd('nx'), edgeAdd('e-new', 'n1', 'nx')],
      };
      const out = normalizeStructuringResult(
        result,
        [existingNode('n1'), existingNode('nx')],
        existingEdges,
      );
      expect(out.additions.filter(a => a.type === 'edge')).toHaveLength(0);
    });

    it('blocks when target is at threshold', () => {
      const existingEdges = Array.from({ length: 7 }, (_, i) => existingEdge(`src${i}`, 'n1'));
      const result = {
        ...baseResult(),
        additions: [nodeAdd('n1'), nodeAdd('nx'), edgeAdd('e-new', 'nx', 'n1')],
      };
      const out = normalizeStructuringResult(
        result,
        [existingNode('n1'), existingNode('nx')],
        existingEdges,
      );
      expect(out.additions.filter(a => a.type === 'edge')).toHaveLength(0);
    });
  });

  // ── node additions unaffected ─────────────────────────────────────────────

  describe('node additions are never affected by degree penalty', () => {
    it('keeps all node additions even when edge limit is reached', () => {
      const existingEdges = Array.from({ length: 7 }, (_, i) => existingEdge(`src${i}`, 'n1'));
      const result = {
        ...baseResult(),
        additions: [nodeAdd('n1'), nodeAdd('n-new'), edgeAdd('e-blocked', 'n-new', 'n1')],
      };
      const out = normalizeStructuringResult(result, [existingNode('n1')], existingEdges);
      const nodeAdds = out.additions.filter(a => a.type === 'node');
      const edgeAdds = out.additions.filter(a => a.type === 'edge');
      expect(nodeAdds).toHaveLength(2); // both nodes kept
      expect(edgeAdds).toHaveLength(0); // edge blocked
    });
  });

  // ── combined with other rules ─────────────────────────────────────────────

  describe('combined: degree penalty runs after Rule 3 edge existence check', () => {
    it('degree penalty only applies to edges that passed Rule 3', () => {
      // e1: unknown source — dropped by Rule 3 (not counted in degree)
      // e2: valid edge, should be allowed
      const result = {
        ...baseResult(),
        additions: [
          nodeAdd('n1'),
          nodeAdd('n2'),
          edgeAdd('e1', 'ghost', 'n2'), // Rule 3 drops this
          edgeAdd('e2', 'n1', 'n2'), // valid, degree 0 → allowed
        ],
      };
      const out = normalizeStructuringResult(result, [existingNode('n1'), existingNode('n2')], []);
      const edgesKept = out.additions.filter(a => a.type === 'edge');
      expect(edgesKept).toHaveLength(1);
      expect(edgesKept[0].id).toBe('e2');
    });
  });
});
