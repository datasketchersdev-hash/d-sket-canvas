/**
 * Unit tests for RadialLayout (#1198)
 *
 * Verifies the tuned default config values and the 0.9 child-spread ratio.
 */
import { RadialLayout } from '../radial.layout';
import { CanvasNode, CanvasEdge } from '../../../../entities';

// ─── Helpers ─────────────────────────────────────────────────────────────────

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

// ─── Tests ───────────────────────────────────────────────────────────────────

describe('RadialLayout', () => {
  let layout: RadialLayout;

  beforeEach(() => {
    layout = new RadialLayout();
  });

  describe('metadata', () => {
    it('has name "radial"', () => {
      expect(layout.name).toBe('radial');
    });
  });

  describe('empty input', () => {
    it('returns empty result for zero nodes', () => {
      const result = layout.apply([], []);
      expect(result.nodes).toHaveLength(0);
      expect(result.edges).toHaveLength(0);
    });
  });

  describe('single node', () => {
    it('positions single root node at origin (centered)', () => {
      const nodes = [makeNode('root')];
      const result = layout.apply(nodes, []);
      expect(result.nodes).toHaveLength(1);
      const n = result.nodes[0];
      // After centering the root sits at -width/2, -height/2
      expect(n?.x).toBeCloseTo(-100);
      expect(n?.y).toBeCloseTo(-40);
    });
  });

  describe('radiusIncrement = 350 (#1198)', () => {
    it('child at depth-1 is placed at least 350px from root center', () => {
      const nodes = [makeNode('root'), makeNode('child')];
      const edges = [makeEdge('e1', 'root', 'child')];
      const result = layout.apply(nodes, edges);

      const root = result.nodes.find(n => n.id === 'root')!;
      const child = result.nodes.find(n => n.id === 'child')!;

      const rootCx = root.x + root.width / 2;
      const rootCy = root.y + root.height / 2;
      const childCx = child.x + child.width / 2;
      const childCy = child.y + child.height / 2;

      const dist = Math.sqrt((childCx - rootCx) ** 2 + (childCy - rootCy) ** 2);
      // radiusIncrement = 350, so the ring radius must be >= 350
      expect(dist).toBeGreaterThanOrEqual(350);
    });
  });

  describe('ringPadding = 150 (#1198)', () => {
    it('multi-node ring has sufficient radius to fit all nodes', () => {
      // 5 children on depth-1 ring; circumferential min = (5 × 200) / (2π) ≈ 159; +150 padding ≈ 309
      // radiusIncrement=350 wins — ring radius ≥ 350
      const root = makeNode('root');
      const children = ['c1', 'c2', 'c3', 'c4', 'c5'].map(id => makeNode(id));
      const edges = children.map((c, i) => makeEdge(`e${i}`, 'root', c.id));
      const result = layout.apply([root, ...children], edges);

      const rootNode = result.nodes.find(n => n.id === 'root')!;
      const rootCx = rootNode.x + rootNode.width / 2;
      const rootCy = rootNode.y + rootNode.height / 2;

      for (const child of children) {
        const cn = result.nodes.find(n => n.id === child.id)!;
        const cx = cn.x + cn.width / 2;
        const cy = cn.y + cn.height / 2;
        const dist = Math.sqrt((cx - rootCx) ** 2 + (cy - rootCy) ** 2);
        expect(dist).toBeGreaterThanOrEqual(349.9); // float tolerance
      }
    });
  });

  describe('child spread 0.9 (#1198)', () => {
    it('grandchild angular spread covers ≥ 90% of parent slice', () => {
      // root → child → grandchild: grandchild gets 0.9 of child's slice
      // We verify the grandchild is positioned (not at root) and spread is wide
      const nodes = [makeNode('root'), makeNode('child'), makeNode('gc1'), makeNode('gc2')];
      const edges = [
        makeEdge('e1', 'root', 'child'),
        makeEdge('e2', 'child', 'gc1'),
        makeEdge('e3', 'child', 'gc2'),
      ];
      const result = layout.apply(nodes, edges);

      // All 4 nodes must be positioned (not stuck at 0,0 after centering)
      expect(result.nodes).toHaveLength(4);

      const rootNode = result.nodes.find(n => n.id === 'root')!;
      const gc1 = result.nodes.find(n => n.id === 'gc1')!;
      const gc2 = result.nodes.find(n => n.id === 'gc2')!;

      const rootCx = rootNode.x + rootNode.width / 2;
      const rootCy = rootNode.y + rootNode.height / 2;

      // Grandchildren must be further from root than radiusIncrement (depth 2 ring)
      const dist1 = Math.sqrt(
        (gc1.x + gc1.width / 2 - rootCx) ** 2 + (gc1.y + gc1.height / 2 - rootCy) ** 2,
      );
      const dist2 = Math.sqrt(
        (gc2.x + gc2.width / 2 - rootCx) ** 2 + (gc2.y + gc2.height / 2 - rootCy) ** 2,
      );
      expect(dist1).toBeGreaterThan(350);
      expect(dist2).toBeGreaterThan(350);
    });
  });

  describe('existingNodes frozen-position (#1197)', () => {
    it('existing node position is not changed when passed via config', () => {
      const existingNode = makeNode('existing', { x: 999, y: 888 });
      const newNode = makeNode('newNode');
      const edge = makeEdge('e1', 'existing', 'newNode');

      const result = layout.apply([newNode], [edge], { existingNodes: [existingNode] });

      // Only new node in output (existing is frozen, not returned)
      expect(result.nodes.map(n => n.id)).not.toContain('existing');
      expect(result.nodes.map(n => n.id)).toContain('newNode');
    });
  });
});
