import { describe, it, expect } from 'vitest';
import { computeIsolatedNodeRatio, jaccard, type GraphIR } from '../graph-ir';

describe('jaccard', () => {
  it('identical graphs → all 1.0', () => {
    const g: GraphIR = {
      nodes: [{ id: 'A' }, { id: 'B' }],
      edges: [{ source: 'A', target: 'B', label: 'x' }],
    };
    const result = jaccard(g, g);
    expect(result.node).toBe(1);
    expect(result.edge).toBe(1);
    expect(result.labeledEdge).toBe(1);
  });

  it('completely disjoint graphs → all 0', () => {
    const a: GraphIR = {
      nodes: [{ id: 'A' }, { id: 'B' }],
      edges: [{ source: 'A', target: 'B' }],
    };
    const b: GraphIR = {
      nodes: [{ id: 'X' }, { id: 'Y' }],
      edges: [{ source: 'X', target: 'Y' }],
    };
    const result = jaccard(a, b);
    expect(result.node).toBe(0);
    expect(result.edge).toBe(0);
    expect(result.labeledEdge).toBe(0);
  });

  it('both empty → all 1.0', () => {
    const empty: GraphIR = { nodes: [], edges: [] };
    const result = jaccard(empty, empty);
    expect(result.node).toBe(1);
    expect(result.edge).toBe(1);
    expect(result.labeledEdge).toBe(1);
  });

  it('partial overlap → correct fractions', () => {
    const a: GraphIR = {
      nodes: [{ id: 'A' }, { id: 'B' }, { id: 'C' }],
      edges: [
        { source: 'A', target: 'B' },
        { source: 'B', target: 'C' },
      ],
    };
    const b: GraphIR = {
      nodes: [{ id: 'A' }, { id: 'B' }, { id: 'D' }],
      edges: [
        { source: 'A', target: 'B' },
        { source: 'B', target: 'D' },
      ],
    };
    const result = jaccard(a, b);
    // nodes: {A,B,C} ∩ {A,B,D} = {A,B}, union = {A,B,C,D} → 2/4 = 0.5
    expect(result.node).toBe(0.5);
    // edges: {A→B, B→C} ∩ {A→B, B→D} = {A→B}, union size 3 → 1/3
    expect(result.edge).toBeCloseTo(1 / 3, 10);
  });

  it('same edges different labels → edge=1, labeledEdge<1', () => {
    const a: GraphIR = {
      nodes: [{ id: 'A' }, { id: 'B' }],
      edges: [{ source: 'A', target: 'B', label: 'yes' }],
    };
    const b: GraphIR = {
      nodes: [{ id: 'A' }, { id: 'B' }],
      edges: [{ source: 'A', target: 'B', label: 'no' }],
    };
    const result = jaccard(a, b);
    expect(result.node).toBe(1);
    expect(result.edge).toBe(1);
    expect(result.labeledEdge).toBe(0); // different labels
  });

  it('one empty, one not → 0 for non-empty metrics', () => {
    const a: GraphIR = {
      nodes: [{ id: 'A' }],
      edges: [],
    };
    const empty: GraphIR = { nodes: [], edges: [] };
    const result = jaccard(a, empty);
    expect(result.node).toBe(0);
    expect(result.edge).toBe(1); // both edge sets empty
    expect(result.labeledEdge).toBe(1); // both edge sets empty
  });

  it('computes isolated node ratio correctly', () => {
    const graph: GraphIR = {
      nodes: [
        { id: 'A' },
        { id: 'B' },
        { id: 'C' },
      ],
      edges: [{ source: 'A', target: 'B' }],
    };
    expect(computeIsolatedNodeRatio(graph)).toBeCloseTo(1 / 3);
  });

  it('computes isolated node ratio as 0 for empty graph', () => {
    expect(computeIsolatedNodeRatio({ nodes: [], edges: [] })).toBe(0);
  });
});
