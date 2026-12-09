/**
 * Regression tests for TreeLayout cycle handling.
 *
 * LLM-generated graphs (e.g. flowcharts with loops) are not guaranteed acyclic.
 * Before the cycle guards, calculateSubtreeWidths / positionChildren recursed
 * infinitely on a back-edge and threw "Maximum call stack size exceeded".
 */
import { TreeLayout } from '../tree.layout';
import { CanvasNode, CanvasEdge } from '../../../../entities';

function makeNode(id: string, overrides: Partial<CanvasNode> = {}): CanvasNode {
  return {
    id,
    x: 0,
    y: 0,
    width: 200,
    height: 80,
    type: 'rectangle',
    label: id,
    ...overrides,
  } as CanvasNode;
}

function makeEdge(id: string, fromNode: string, toNode: string): CanvasEdge {
  return { id, fromNode, toNode } as CanvasEdge;
}

describe('TreeLayout — cyclic graphs', () => {
  let layout: TreeLayout;

  beforeEach(() => {
    layout = new TreeLayout();
  });

  it('does not overflow the stack on a direct 2-node cycle (A→B→A)', () => {
    const nodes = [makeNode('A'), makeNode('B')];
    const edges = [makeEdge('e1', 'A', 'B'), makeEdge('e2', 'B', 'A')];

    let result!: ReturnType<typeof layout.apply>;
    expect(() => {
      result = layout.apply(nodes, edges);
    }).not.toThrow();

    // Every node is positioned exactly once (no duplicates, none dropped).
    expect(result.nodes).toHaveLength(2);
    expect(new Set(result.nodes.map(n => n.id))).toEqual(new Set(['A', 'B']));
  });

  it('does not overflow on a self-loop (A→A)', () => {
    const nodes = [makeNode('A'), makeNode('B')];
    const edges = [makeEdge('e1', 'A', 'A'), makeEdge('e2', 'A', 'B')];

    const result = layout.apply(nodes, edges);
    expect(result.nodes).toHaveLength(2);
  });

  it('does not overflow on a longer cycle (A→B→C→A) and positions all nodes once', () => {
    const nodes = [makeNode('A'), makeNode('B'), makeNode('C')];
    const edges = [
      makeEdge('e1', 'A', 'B'),
      makeEdge('e2', 'B', 'C'),
      makeEdge('e3', 'C', 'A'),
    ];

    const result = layout.apply(nodes, edges);
    expect(result.nodes).toHaveLength(3);
    expect(new Set(result.nodes.map(n => n.id))).toEqual(new Set(['A', 'B', 'C']));
  });

  it('still lays out an acyclic tree without duplicating shared context', () => {
    const nodes = [makeNode('root'), makeNode('c1'), makeNode('c2')];
    const edges = [makeEdge('e1', 'root', 'c1'), makeEdge('e2', 'root', 'c2')];

    const result = layout.apply(nodes, edges);
    expect(result.nodes).toHaveLength(3);
  });
});
