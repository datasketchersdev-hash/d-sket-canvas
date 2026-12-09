import { describe, it, expect } from 'vitest';
import {
  computeIsolatedNodeRatio,
  jaccard,
  type GraphIR,
} from '../graph-metrics';
import {
  computeIsolatedNodeRatio as sharedComputeIsolatedNodeRatio,
  jaccard as sharedJaccard,
  type GraphIR as SharedGraphIR,
} from '../../packages/shared/src/graph-ir';

describe('graph-metrics', () => {
  it('delegates jaccard to shared implementation', () => {
    const a: GraphIR = {
      nodes: [{ id: 'A' }, { id: 'B' }, { id: 'C' }],
      edges: [
        { source: 'A', target: 'B', label: 'yes' },
        { source: 'B', target: 'C', label: 'no' },
      ],
    };
    const b: GraphIR = {
      nodes: [{ id: 'A' }, { id: 'X' }, { id: 'C' }],
      edges: [{ source: 'A', target: 'B', label: 'yes' }],
    };
    const sharedResult = sharedJaccard(a as SharedGraphIR, b as SharedGraphIR);
    const localResult = jaccard(a, b);
    expect(localResult).toEqual(sharedResult);
  });

  it('delegates isolated node ratio to shared implementation', () => {
    const graph: GraphIR = {
      nodes: [{ id: 'A' }, { id: 'B' }, { id: 'C' }, { id: 'D' }],
      edges: [{ source: 'A', target: 'B' }, { source: 'B', target: 'C' }],
    };
    expect(computeIsolatedNodeRatio(graph)).toBe(sharedComputeIsolatedNodeRatio(graph as SharedGraphIR));
  });
});
