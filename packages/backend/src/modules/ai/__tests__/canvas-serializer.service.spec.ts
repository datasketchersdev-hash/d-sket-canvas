/**
 * CanvasSerializerService Unit Tests
 *
 * Covers:
 * - Node serialization by type (text, group, link, file, markdown)
 * - Group bounding-box hierarchy
 * - Edge direction: `direction` field + fromEnd/toEnd fallback
 * - lineStyle dashed/dotted → same 점선 representation
 * - Truncate: max nodes + connectivity priority
 * - Empty canvas handling
 */

import { CanvasSerializerService } from '../services/canvas-serializer.service';
import { CanvasNode, CanvasEdge } from '../../../entities/canvas.entity';

describe('CanvasSerializerService', () => {
  let service: CanvasSerializerService;

  beforeEach(() => {
    service = new CanvasSerializerService();
  });

  // ============================================================================
  // Empty Canvas
  // ============================================================================

  describe('Empty canvas', () => {
    it('should return empty message for empty nodes array', () => {
      const result = service.serialize([], []);
      expect(result.text).toBe('(캔버스가 비어있습니다)');
      expect(result.truncated).toBe(false);
      expect(result.includedNodeCount).toBe(0);
    });
  });

  // ============================================================================
  // Node Serialization
  // ============================================================================

  describe('Node type serialization', () => {
    const mkNode = (overrides: Partial<CanvasNode>): CanvasNode => ({
      id: 'n1',
      type: 'text',
      x: 0,
      y: 0,
      width: 200,
      height: 80,
      ...overrides,
    });

    it('should serialize text node', () => {
      const result = service.serialize([mkNode({ text: '로그인 요청' })], []);
      expect(result.text).toContain('[노드] 로그인 요청');
    });

    it('should serialize group node with label', () => {
      const result = service.serialize(
        [mkNode({ id: 'g1', type: 'group', label: '사용자 인증', width: 400, height: 300 })],
        [],
      );
      expect(result.text).toContain('[그룹] 사용자 인증');
    });

    it('should serialize link node', () => {
      const result = service.serialize(
        [mkNode({ type: 'link', url: 'https://example.com', text: 'Homepage' })],
        [],
      );
      expect(result.text).toContain('[링크]');
      expect(result.text).toContain('https://example.com');
    });

    it('should serialize file node', () => {
      const result = service.serialize([mkNode({ type: 'file', file: 'report.pdf' })], []);
      expect(result.text).toContain('[파일] report.pdf');
    });

    it('should serialize markdown node with markdown stripped', () => {
      const result = service.serialize(
        [mkNode({ type: 'markdown', text: '## 제목\n**강조** 텍스트' })],
        [],
      );
      expect(result.text).toContain('[마크다운]');
      expect(result.text).not.toContain('##');
      expect(result.text).not.toContain('**');
    });
  });

  // ============================================================================
  // Group Hierarchy
  // ============================================================================

  describe('Group hierarchy', () => {
    it('should indent child nodes under group', () => {
      const nodes: CanvasNode[] = [
        {
          id: 'g1',
          type: 'group',
          label: '사용자 인증',
          x: 0,
          y: 0,
          width: 400,
          height: 300,
          text: undefined,
        },
        { id: 'n1', type: 'text', text: '로그인 요청', x: 50, y: 50, width: 200, height: 80 },
        { id: 'n2', type: 'text', text: '세션 저장', x: 500, y: 50, width: 200, height: 80 },
      ];

      const result = service.serialize(nodes, []);
      // Group should appear first
      expect(result.text).toContain('[그룹] 사용자 인증');
      // Child node (inside group bounds) should be indented
      const lines = result.text.split('\n');
      const groupLine = lines.findIndex(l => l.includes('[그룹]'));
      const childLine = lines.findIndex(l => l.includes('로그인 요청'));
      expect(childLine).toBeGreaterThan(groupLine);
      expect(lines[childLine]).toMatch(/^\s{2}/); // indented with 2 spaces
      // Non-child (outside group bounds) should NOT be indented
      const outsideLine = lines.findIndex(l => l.includes('세션 저장'));
      expect(lines[outsideLine]).not.toMatch(/^\s{2}/);
    });
  });

  // ============================================================================
  // Edge Serialization — Direction (FE-001 field, forward/both/none)
  // ============================================================================

  describe('Edge direction serialization', () => {
    const n1: CanvasNode = {
      id: 'n1',
      type: 'text',
      text: 'A',
      x: 0,
      y: 0,
      width: 100,
      height: 50,
    };
    const n2: CanvasNode = {
      id: 'n2',
      type: 'text',
      text: 'B',
      x: 200,
      y: 0,
      width: 100,
      height: 50,
    };
    const mkEdge = (overrides: Partial<CanvasEdge>): CanvasEdge => ({
      id: 'e1',
      fromNode: 'n1',
      toNode: 'n2',
      ...overrides,
    });

    it('should render forward arrow (→) with direction=forward', () => {
      const result = service.serialize([n1, n2], [mkEdge({ direction: 'forward' })]);
      expect(result.text).toContain('A → B');
    });

    it('should render bidirectional (↔) with direction=both', () => {
      const result = service.serialize([n1, n2], [mkEdge({ direction: 'both' })]);
      expect(result.text).toContain('A ↔ B');
    });

    it('should render line (─) with direction=none', () => {
      const result = service.serialize([n1, n2], [mkEdge({ direction: 'none' })]);
      expect(result.text).toContain('A ─ B');
    });

    it('should fallback to fromEnd/toEnd when direction is not set', () => {
      const result = service.serialize([n1, n2], [mkEdge({ toEnd: 'arrow' })]);
      expect(result.text).toContain('A → B');
    });

    it('should render bidirectional via fromEnd+toEnd fallback', () => {
      const result = service.serialize([n1, n2], [mkEdge({ fromEnd: 'arrow', toEnd: 'arrow' })]);
      expect(result.text).toContain('A ↔ B');
    });

    it('should render line when no direction and no arrows', () => {
      const result = service.serialize([n1, n2], [mkEdge({})]);
      expect(result.text).toContain('A ─ B');
    });
  });

  // ============================================================================
  // Edge Serialization — Dashed/Dotted (lineStyle spec v2)
  // ============================================================================

  describe('Dashed/dotted edge serialization', () => {
    const n1: CanvasNode = {
      id: 'n1',
      type: 'text',
      text: 'A',
      x: 0,
      y: 0,
      width: 100,
      height: 50,
    };
    const n2: CanvasNode = {
      id: 'n2',
      type: 'text',
      text: 'B',
      x: 200,
      y: 0,
      width: 100,
      height: 50,
    };
    const mkEdge = (overrides: Partial<CanvasEdge>): CanvasEdge => ({
      id: 'e1',
      fromNode: 'n1',
      toNode: 'n2',
      ...overrides,
    });

    it('lineStyle=dashed → 점선 표현 (···)', () => {
      const result = service.serialize(
        [n1, n2],
        [mkEdge({ lineStyle: 'dashed', direction: 'forward' })],
      );
      expect(result.text).toContain('···');
    });

    it('lineStyle=dotted → same 점선 표현 (···) — spec v2 동일 처리', () => {
      const result = service.serialize(
        [n1, n2],
        [mkEdge({ lineStyle: 'dotted', direction: 'forward' })],
      );
      expect(result.text).toContain('···');
    });

    it('dashed=true (legacy) → 점선 표현', () => {
      const result = service.serialize([n1, n2], [mkEdge({ dashed: true, direction: 'forward' })]);
      expect(result.text).toContain('···');
    });

    it('lineStyle=solid → 실선 (점선 아님)', () => {
      const result = service.serialize(
        [n1, n2],
        [mkEdge({ lineStyle: 'solid', direction: 'forward' })],
      );
      expect(result.text).not.toContain('···');
      expect(result.text).toContain('A → B');
    });

    it('should include edge label in dashed representation', () => {
      const result = service.serialize(
        [n1, n2],
        [mkEdge({ lineStyle: 'dashed', label: '확인', direction: 'forward' })],
      );
      expect(result.text).toContain('확인');
      expect(result.text).toContain('···');
    });
  });

  // ============================================================================
  // Edge with Label
  // ============================================================================

  describe('Edge label', () => {
    const n1: CanvasNode = {
      id: 'n1',
      type: 'text',
      text: 'A',
      x: 0,
      y: 0,
      width: 100,
      height: 50,
    };
    const n2: CanvasNode = {
      id: 'n2',
      type: 'text',
      text: 'B',
      x: 200,
      y: 0,
      width: 100,
      height: 50,
    };

    it('should include label in solid forward edge', () => {
      const result = service.serialize(
        [n1, n2],
        [
          {
            id: 'e1',
            fromNode: 'n1',
            toNode: 'n2',
            label: '검증 성공',
            direction: 'forward',
          },
        ],
      );
      expect(result.text).toContain('--검증 성공-->');
    });
  });

  // ============================================================================
  // Truncation
  // ============================================================================

  describe('Truncation', () => {
    const makeNodes = (count: number): CanvasNode[] =>
      Array.from({ length: count }, (_, i) => ({
        id: `n${i}`,
        type: 'text' as const,
        text: `노드${i}`,
        x: 0,
        y: 0,
        width: 100,
        height: 50,
      }));

    it('should not truncate when nodes <= maxNodes', () => {
      const result = service.serialize(makeNodes(10), [], 50);
      expect(result.truncated).toBe(false);
      expect(result.includedNodeCount).toBe(10);
    });

    it('should truncate when nodes > maxNodes', () => {
      const result = service.serialize(makeNodes(60), [], 50);
      expect(result.truncated).toBe(true);
      expect(result.includedNodeCount).toBe(50);
    });

    it('should prioritize group nodes in truncation', () => {
      const nodes: CanvasNode[] = [
        ...makeNodes(55),
        { id: 'group1', type: 'group', label: '중요 그룹', x: 600, y: 0, width: 400, height: 300 },
      ];
      const result = service.serialize(nodes, [], 50);
      expect(result.truncated).toBe(true);
      expect(result.text).toContain('[그룹] 중요 그룹');
    });

    it('should prioritize most-connected nodes', () => {
      const nodes = makeNodes(55);
      // Make n0 heavily connected
      const edges: CanvasEdge[] = Array.from({ length: 10 }, (_, i) => ({
        id: `e${i}`,
        fromNode: 'n0',
        toNode: `n${i + 1}`,
      }));
      const result = service.serialize(nodes, edges, 10);
      expect(result.text).toContain('노드0'); // Most connected should be included
    });
  });

  // ============================================================================
  // Section Structure
  // ============================================================================

  describe('Output structure', () => {
    it('should include [연결] section when edges exist', () => {
      const nodes: CanvasNode[] = [
        { id: 'n1', type: 'text', text: 'A', x: 0, y: 0, width: 100, height: 50 },
        { id: 'n2', type: 'text', text: 'B', x: 200, y: 0, width: 100, height: 50 },
      ];
      const edges: CanvasEdge[] = [
        { id: 'e1', fromNode: 'n1', toNode: 'n2', direction: 'forward' },
      ];
      const result = service.serialize(nodes, edges);
      expect(result.text).toContain('[연결]');
    });

    it('should NOT include [연결] section when no edges', () => {
      const nodes: CanvasNode[] = [
        { id: 'n1', type: 'text', text: 'A', x: 0, y: 0, width: 100, height: 50 },
      ];
      const result = service.serialize(nodes, []);
      expect(result.text).not.toContain('[연결]');
    });
  });
});
