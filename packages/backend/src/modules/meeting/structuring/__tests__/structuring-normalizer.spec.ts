/**
 * StructuringNormalizer unit tests (#1097)
 *
 * Covers the four normalisation rules:
 *  1. Deduplicate additions by id (keep last)
 *  2. Removals win over conflicting additions and modifications
 *  3. Edge source/target existence validation
 *  4. Modifications for non-existing ids are dropped
 */

import { normalizeStructuringResult } from '../structuring-normalizer';
import { StructuringResult } from '../structuring-strategy.interface';

const baseResult = (): StructuringResult => ({
  additions: [],
  modifications: [],
  removals: [],
  detectedStrategy: 'hybrid',
});

const node = (id: string) => ({ id }) as { id: string };
const edge = (id: string) => ({ id }) as { id: string };

describe('normalizeStructuringResult', () => {
  // ──────────────────────────────────────────────────────────────────────────
  // Rule 1: deduplicate additions
  // ──────────────────────────────────────────────────────────────────────────
  describe('Rule 1 — deduplicate additions by id', () => {
    it('keeps a single addition unchanged', () => {
      const result = {
        ...baseResult(),
        additions: [{ id: 'n1', type: 'node' as const, data: { label: 'A' } }],
      };
      const out = normalizeStructuringResult(result, [], []);
      expect(out.additions).toHaveLength(1);
      expect(out.additions[0].id).toBe('n1');
    });

    it('deduplicates duplicate addition ids — keeps last', () => {
      const result = {
        ...baseResult(),
        additions: [
          { id: 'n1', type: 'node' as const, data: { label: 'first' } },
          { id: 'n1', type: 'node' as const, data: { label: 'second' } },
        ],
      };
      const out = normalizeStructuringResult(result, [], []);
      expect(out.additions).toHaveLength(1);
      expect(out.additions[0].data.label).toBe('second');
    });

    it('handles empty additions', () => {
      const out = normalizeStructuringResult(baseResult(), [], []);
      expect(out.additions).toEqual([]);
    });
  });

  // ──────────────────────────────────────────────────────────────────────────
  // Rule 2: removals win
  // ──────────────────────────────────────────────────────────────────────────
  describe('Rule 2 — removals win over conflicting additions/modifications', () => {
    it('drops an addition whose id is also in removals', () => {
      const result = {
        ...baseResult(),
        additions: [{ id: 'n1', type: 'node' as const, data: {} }],
        removals: ['n1'],
      };
      const out = normalizeStructuringResult(result, [], []);
      expect(out.additions).toHaveLength(0);
      expect(out.removals).toContain('n1');
    });

    it('drops a modification whose id is also in removals', () => {
      const result = {
        ...baseResult(),
        modifications: [{ id: 'n2', updates: { label: 'x' } }],
        removals: ['n2'],
      };
      const out = normalizeStructuringResult(result, [node('n2')], []);
      expect(out.modifications).toHaveLength(0);
      expect(out.removals).toContain('n2');
    });

    it('keeps additions and modifications not in removals', () => {
      const result = {
        ...baseResult(),
        additions: [{ id: 'n1', type: 'node' as const, data: {} }],
        modifications: [{ id: 'n2', updates: {} }],
        removals: ['n99'],
      };
      const out = normalizeStructuringResult(result, [node('n2')], []);
      expect(out.additions).toHaveLength(1);
      expect(out.modifications).toHaveLength(1);
    });
  });

  // ──────────────────────────────────────────────────────────────────────────
  // Rule 3: edge source/target existence
  // ──────────────────────────────────────────────────────────────────────────
  describe('Rule 3 — edge source/target must exist', () => {
    it('keeps a valid edge whose source and target are existing nodes', () => {
      const result = {
        ...baseResult(),
        additions: [{ id: 'e1', type: 'edge' as const, data: { source: 'n1', target: 'n2' } }],
      };
      const out = normalizeStructuringResult(result, [node('n1'), node('n2')], []);
      expect(out.additions).toHaveLength(1);
    });

    it('keeps a valid edge whose source/target are newly added nodes in same result', () => {
      const result = {
        ...baseResult(),
        additions: [
          { id: 'n1', type: 'node' as const, data: {} },
          { id: 'n2', type: 'node' as const, data: {} },
          { id: 'e1', type: 'edge' as const, data: { source: 'n1', target: 'n2' } },
        ],
      };
      const out = normalizeStructuringResult(result, [], []);
      expect(out.additions.find(a => a.id === 'e1')).toBeDefined();
    });

    it('drops an edge with unknown source', () => {
      const result = {
        ...baseResult(),
        additions: [{ id: 'e1', type: 'edge' as const, data: { source: 'ghost', target: 'n2' } }],
      };
      const out = normalizeStructuringResult(result, [node('n2')], []);
      expect(out.additions).toHaveLength(0);
    });

    it('drops an edge with unknown target', () => {
      const result = {
        ...baseResult(),
        additions: [{ id: 'e1', type: 'edge' as const, data: { source: 'n1', target: 'ghost' } }],
      };
      const out = normalizeStructuringResult(result, [node('n1')], []);
      expect(out.additions).toHaveLength(0);
    });

    it('drops an edge missing source/target fields entirely', () => {
      const result = {
        ...baseResult(),
        additions: [{ id: 'e1', type: 'edge' as const, data: {} }],
      };
      const out = normalizeStructuringResult(result, [], []);
      expect(out.additions).toHaveLength(0);
    });
  });

  // ──────────────────────────────────────────────────────────────────────────
  // Rule 4: modifications for unknown ids
  // ──────────────────────────────────────────────────────────────────────────
  describe('Rule 4 — modifications for non-existing ids are dropped', () => {
    it('keeps a modification targeting an existing node', () => {
      const result = {
        ...baseResult(),
        modifications: [{ id: 'n1', updates: { label: 'updated' } }],
      };
      const out = normalizeStructuringResult(result, [node('n1')], []);
      expect(out.modifications).toHaveLength(1);
    });

    it('keeps a modification targeting an existing edge', () => {
      const result = {
        ...baseResult(),
        modifications: [{ id: 'e1', updates: { label: 'updated' } }],
      };
      const out = normalizeStructuringResult(result, [], [edge('e1')]);
      expect(out.modifications).toHaveLength(1);
    });

    it('drops a modification targeting an unknown id', () => {
      const result = {
        ...baseResult(),
        modifications: [{ id: 'ghost', updates: { label: 'x' } }],
      };
      const out = normalizeStructuringResult(result, [], []);
      expect(out.modifications).toHaveLength(0);
    });
  });

  // ──────────────────────────────────────────────────────────────────────────
  // Passthrough
  // ──────────────────────────────────────────────────────────────────────────
  describe('passthrough', () => {
    it('preserves detectedStrategy and reasoning unchanged', () => {
      const result: StructuringResult = {
        ...baseResult(),
        detectedStrategy: 'mindmap',
        reasoning: 'because reasons',
      };
      const out = normalizeStructuringResult(result, [], []);
      expect(out.detectedStrategy).toBe('mindmap');
      expect(out.reasoning).toBe('because reasons');
    });

    it('preserves clean removals list unchanged', () => {
      const result = { ...baseResult(), removals: ['x', 'y'] };
      const out = normalizeStructuringResult(result, [], []);
      expect(out.removals).toEqual(['x', 'y']);
    });

    it('handles completely empty result without throwing', () => {
      expect(() => normalizeStructuringResult(baseResult(), [], [])).not.toThrow();
    });
  });

  // ──────────────────────────────────────────────────────────────────────────
  // Combined scenario
  // ──────────────────────────────────────────────────────────────────────────
  describe('combined scenario', () => {
    it('applies all four rules in a single result', () => {
      const existingNodes = [node('existing-node')];
      const existingEdges = [edge('existing-edge')];

      const result: StructuringResult = {
        detectedStrategy: 'flowchart',
        additions: [
          // dup — should be deduped (keep last)
          { id: 'dup', type: 'node', data: { label: 'first' } },
          { id: 'dup', type: 'node', data: { label: 'second' } },
          // in removals — should be dropped (rule 2)
          { id: 'to-be-removed', type: 'node', data: {} },
          // valid node
          { id: 'new-node', type: 'node', data: {} },
          // edge with unknown source (rule 3)
          { id: 'bad-edge', type: 'edge', data: { source: 'ghost', target: 'new-node' } },
          // valid edge (source=existing-node, target=new-node)
          { id: 'good-edge', type: 'edge', data: { source: 'existing-node', target: 'new-node' } },
        ],
        modifications: [
          // valid
          { id: 'existing-node', updates: { label: 'updated' } },
          // in removals — dropped (rule 2)
          { id: 'also-removed', updates: {} },
          // unknown — dropped (rule 4)
          { id: 'phantom', updates: {} },
        ],
        removals: ['to-be-removed', 'also-removed'],
      };

      const out = normalizeStructuringResult(result, existingNodes, existingEdges);

      // additions: dup (kept last), new-node, good-edge; bad-edge and to-be-removed dropped
      expect(out.additions.find(a => a.id === 'dup')?.data.label).toBe('second');
      expect(out.additions.find(a => a.id === 'new-node')).toBeDefined();
      expect(out.additions.find(a => a.id === 'good-edge')).toBeDefined();
      expect(out.additions.find(a => a.id === 'bad-edge')).toBeUndefined();
      expect(out.additions.find(a => a.id === 'to-be-removed')).toBeUndefined();

      // modifications: only existing-node survives
      expect(out.modifications).toHaveLength(1);
      expect(out.modifications[0].id).toBe('existing-node');

      expect(out.removals).toEqual(['to-be-removed', 'also-removed']);
    });
  });
});
