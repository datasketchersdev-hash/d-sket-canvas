/**
 * ContextRetrievalService — unit tests (#1178)
 *
 * Covers:
 *  1.  tokenize() — basic splitting
 *  2.  tokenize() — Korean stop-word removal
 *  3.  tokenize() — English stop-word removal
 *  4.  tokenize() — minimum length filter
 *  5.  tokenize() — empty / whitespace-only input
 *  6.  tokenize() — mixed Korean+English instruction
 *  7.  selectRelevantNodes() — returns directly matched nodes
 *  8.  selectRelevantNodes() — no keywords → empty result
 *  9.  selectRelevantNodes() — no nodes match → empty result
 * 10.  selectRelevantNodes() — 1-hop expansion (connected node pulled in)
 * 11.  selectRelevantNodes() — 1-hop does NOT include already-matched nodes twice
 * 12.  selectRelevantNodes() — bidirectional 1-hop (toNode → fromNode)
 * 13.  selectRelevantNodes() — matched nodes always kept within token budget
 * 14.  selectRelevantNodes() — hop nodes trimmed when token budget exceeded
 * 15.  selectRelevantNodes() — truncated=false when budget not exceeded
 * 16.  selectRelevantNodes() — keyword extraction reflects in result.keywords
 * 17.  buildAdjacency() — undirected adjacency map
 * 18.  extractTextFields() — pulls text, label, file, url
 * 19.  extractTextFields() — excludes undefined/empty fields
 * 20.  selectRelevantNodes() — instruction with only action words → empty
 * 21.  selectRelevantNodes() — case-insensitive match (node text uppercase)
 * 22.  selectRelevantNodes() — multi-hop does NOT expand beyond 1 hop
 * 23.  selectRelevantNodes() — multiple keywords, any match is sufficient
 * 24.  selectRelevantNodes() — default token budget used when not specified
 */

import 'reflect-metadata';
import { ContextRetrievalService } from '../context-retrieval.service';
import { CanvasNode, CanvasEdge } from '../../../../entities/canvas.entity';

// ─── Helpers ──────────────────────────────────────────────────────────────────

function makeNode(overrides: Partial<CanvasNode> & { id: string }): CanvasNode {
  return {
    type: 'text',
    x: 0,
    y: 0,
    width: 100,
    height: 50,
    text: '',
    ...overrides,
  } as CanvasNode;
}

function makeEdge(from: string, to: string, id?: string): CanvasEdge {
  return { id: id ?? `${from}-${to}`, fromNode: from, toNode: to };
}

// ─── Tests ────────────────────────────────────────────────────────────────────

describe('ContextRetrievalService', () => {
  let svc: ContextRetrievalService;

  beforeEach(() => {
    svc = new ContextRetrievalService();
  });

  // ── 1-6: tokenize() ────────────────────────────────────────────────────────

  describe('tokenize()', () => {
    it('1. splits on whitespace and punctuation', () => {
      const tokens = svc.tokenize('hello world, foo-bar');
      expect(tokens).toContain('hello');
      expect(tokens).toContain('world');
      expect(tokens).toContain('foo');
      expect(tokens).toContain('bar');
    });

    it('2. removes Korean stop-words', () => {
      const tokens = svc.tokenize('결제 모듈 수정해주세요');
      expect(tokens).not.toContain('수정해주세요');
      expect(tokens).toContain('결제');
      expect(tokens).toContain('모듈');
    });

    it('3. removes English stop-words', () => {
      const tokens = svc.tokenize('please update the payment module');
      expect(tokens).not.toContain('please');
      expect(tokens).not.toContain('the');
      expect(tokens).not.toContain('update');
      expect(tokens).toContain('payment');
      expect(tokens).toContain('module');
    });

    it('4. filters tokens shorter than 2 characters', () => {
      const tokens = svc.tokenize('a go do it');
      // 'a' and 'i' filtered by length; 'go' and 'do' filtered as stop-words
      expect(tokens).not.toContain('a');
      expect(tokens).not.toContain('i');
    });

    it('5. returns empty array for empty or whitespace-only input', () => {
      expect(svc.tokenize('')).toEqual([]);
      expect(svc.tokenize('   ')).toEqual([]);
    });

    it('6. handles mixed Korean+English instruction', () => {
      const tokens = svc.tokenize('User 테이블의 email 컬럼 변경해');
      expect(tokens).toContain('user');
      expect(tokens).toContain('테이블의'); // not in stop-list exactly; kept
      expect(tokens).toContain('email');
      expect(tokens).toContain('컬럼');
      expect(tokens).not.toContain('변경해');
    });
  });

  // ── 7-16: selectRelevantNodes() ────────────────────────────────────────────

  describe('selectRelevantNodes()', () => {
    it('7. returns directly matched nodes', () => {
      const nodes = [
        makeNode({ id: 'n1', text: '결제 모듈' }),
        makeNode({ id: 'n2', text: '사용자 관리' }),
      ];
      const result = svc.selectRelevantNodes('결제 정보 수정해주세요', nodes, []);
      const ids = result.nodes.map(n => n.id);
      expect(ids).toContain('n1');
      expect(ids).not.toContain('n2');
    });

    it('8. returns empty result when no meaningful keywords', () => {
      const nodes = [makeNode({ id: 'n1', text: '결제' })];
      const result = svc.selectRelevantNodes('수정해주세요', nodes, []);
      expect(result.nodes).toHaveLength(0);
      expect(result.keywords).toHaveLength(0);
    });

    it('9. returns empty result when no nodes match', () => {
      const nodes = [makeNode({ id: 'n1', text: '재고 관리' })];
      const result = svc.selectRelevantNodes('결제 모듈', nodes, []);
      expect(result.nodes).toHaveLength(0);
      expect(result.matchedNodeIds.size).toBe(0);
    });

    it('10. 1-hop expansion pulls in directly connected node', () => {
      const nodes = [
        makeNode({ id: 'n1', text: '결제 모듈' }),
        makeNode({ id: 'n2', text: '외부 PG 연동' }), // connected to n1
        makeNode({ id: 'n3', text: '재고 관리' }), // not connected
      ];
      const edges = [makeEdge('n1', 'n2')];
      const result = svc.selectRelevantNodes('결제', nodes, edges);
      const ids = result.nodes.map(n => n.id);
      expect(ids).toContain('n1'); // direct match
      expect(ids).toContain('n2'); // 1-hop
      expect(ids).not.toContain('n3'); // unrelated
    });

    it('11. matched node not duplicated as hop node', () => {
      const nodes = [
        makeNode({ id: 'n1', text: '결제' }),
        makeNode({ id: 'n2', text: '결제 내역' }), // also matches
      ];
      const edges = [makeEdge('n1', 'n2')];
      const result = svc.selectRelevantNodes('결제', nodes, edges);
      expect(result.matchedNodeIds.has('n1')).toBe(true);
      expect(result.matchedNodeIds.has('n2')).toBe(true);
      expect(result.hopNodeIds.has('n2')).toBe(false);
      // n2 appears exactly once in final nodes
      const count = result.nodes.filter(n => n.id === 'n2').length;
      expect(count).toBe(1);
    });

    it('12. 1-hop is bidirectional (toNode → fromNode)', () => {
      const nodes = [
        makeNode({ id: 'source', text: '결제 서버' }),
        makeNode({ id: 'target', text: '알림 서비스' }),
      ];
      const edges = [makeEdge('source', 'target')];
      // Match the target; source should be pulled in via reverse hop
      const result = svc.selectRelevantNodes('알림', nodes, edges);
      const ids = result.nodes.map(n => n.id);
      expect(ids).toContain('target');
      expect(ids).toContain('source');
    });

    it('13. matched nodes are always kept when token budget is tight', () => {
      // Create many hop nodes to fill the budget, matched node must still appear
      const matchedNode = makeNode({ id: 'matched', text: '핵심결제로직'.repeat(10) });
      const hopNodes = Array.from({ length: 50 }, (_, i) =>
        makeNode({ id: `hop${i}`, text: `hop content ${i}` }),
      );
      const edges = hopNodes.map(h => makeEdge('matched', h.id));
      const allNodes = [matchedNode, ...hopNodes];

      const result = svc.selectRelevantNodes('핵심결제로직', allNodes, edges, {
        tokenBudget: 10, // very tight
      });

      const ids = result.nodes.map(n => n.id);
      expect(ids).toContain('matched');
    });

    it('14. hop nodes are trimmed when token budget is exceeded', () => {
      const matchedNode = makeNode({ id: 'matched', text: '결제' });
      const hopNodes = Array.from({ length: 100 }, (_, i) =>
        makeNode({ id: `hop${i}`, text: `external service ${i} detailed description` }),
      );
      const edges = hopNodes.map(h => makeEdge('matched', h.id));
      const allNodes = [matchedNode, ...hopNodes];

      const result = svc.selectRelevantNodes('결제', allNodes, edges, {
        tokenBudget: 20,
      });

      expect(result.truncated).toBe(true);
      expect(result.nodes.length).toBeLessThan(allNodes.length);
    });

    it('15. truncated=false when all nodes fit within budget', () => {
      const nodes = [makeNode({ id: 'n1', text: '결제' }), makeNode({ id: 'n2', text: '연동' })];
      const edges = [makeEdge('n1', 'n2')];
      const result = svc.selectRelevantNodes('결제', nodes, edges, {
        tokenBudget: 10_000,
      });
      expect(result.truncated).toBe(false);
    });

    it('16. result.keywords reflects extracted tokens', () => {
      const nodes = [makeNode({ id: 'n1', text: '결제' })];
      const result = svc.selectRelevantNodes('결제 모듈 수정해주세요', nodes, []);
      expect(result.keywords).toContain('결제');
      expect(result.keywords).toContain('모듈');
      expect(result.keywords).not.toContain('수정해주세요');
    });

    it('20. instruction with only action words returns empty set', () => {
      const nodes = [makeNode({ id: 'n1', text: '결제' })];
      const result = svc.selectRelevantNodes('변경해주세요 수정해 삭제해', nodes, []);
      expect(result.nodes).toHaveLength(0);
      expect(result.keywords).toHaveLength(0);
    });

    it('21. matching is case-insensitive (node text uppercase)', () => {
      const nodes = [makeNode({ id: 'n1', text: 'PAYMENT MODULE' })];
      const result = svc.selectRelevantNodes('payment information', nodes, []);
      const ids = result.nodes.map(n => n.id);
      expect(ids).toContain('n1');
    });

    it('22. 1-hop does NOT expand to 2-hop nodes', () => {
      const nodes = [
        makeNode({ id: 'n1', text: '결제' }), // matched
        makeNode({ id: 'n2', text: '연동' }), // 1-hop from n1
        makeNode({ id: 'n3', text: '로그' }), // 2-hop from n1 (via n2)
      ];
      const edges = [makeEdge('n1', 'n2'), makeEdge('n2', 'n3')];
      const result = svc.selectRelevantNodes('결제', nodes, edges);
      const ids = result.nodes.map(n => n.id);
      expect(ids).toContain('n1');
      expect(ids).toContain('n2');
      expect(ids).not.toContain('n3'); // 2-hop, excluded
    });

    it('23. any keyword match is sufficient (OR logic)', () => {
      const nodes = [makeNode({ id: 'n1', text: '결제' }), makeNode({ id: 'n2', text: '로그인' })];
      const result = svc.selectRelevantNodes('결제 로그인', nodes, []);
      const ids = result.nodes.map(n => n.id);
      expect(ids).toContain('n1');
      expect(ids).toContain('n2');
    });

    it('24. uses default token budget when not specified', () => {
      // With default 2000 budget, a small canvas should never be truncated
      const nodes = Array.from({ length: 10 }, (_, i) =>
        makeNode({ id: `n${i}`, text: `결제 항목 ${i}` }),
      );
      const result = svc.selectRelevantNodes('결제', nodes, []);
      expect(result.truncated).toBe(false);
      expect(result.nodes.length).toBe(10);
    });
  });

  // ── 17-19: buildAdjacency() / extractTextFields() ─────────────────────────

  describe('buildAdjacency()', () => {
    it('17. builds undirected adjacency from edges', () => {
      const edges = [makeEdge('a', 'b'), makeEdge('b', 'c')];
      const adj = svc.buildAdjacency(edges);
      expect(adj.get('a')).toContain('b');
      expect(adj.get('b')).toContain('a'); // reverse
      expect(adj.get('b')).toContain('c');
      expect(adj.get('c')).toContain('b'); // reverse
    });
  });

  describe('extractTextFields()', () => {
    it('18. extracts text, label, file, url fields', () => {
      const node = makeNode({
        id: 'n1',
        text: 'hello',
        label: 'world',
        file: 'path/to/file.pdf',
        url: 'https://example.com',
      } as any);
      const fields = svc.extractTextFields(node);
      expect(fields).toContain('hello');
      expect(fields).toContain('world');
      expect(fields).toContain('path/to/file.pdf');
      expect(fields).toContain('https://example.com');
    });

    it('19. excludes undefined and empty fields', () => {
      const node = makeNode({ id: 'n1', text: '' });
      const fields = svc.extractTextFields(node);
      // text is empty — not included; id is included
      expect(fields).not.toContain('');
      expect(fields.filter(f => f.length === 0)).toHaveLength(0);
    });
  });
});
