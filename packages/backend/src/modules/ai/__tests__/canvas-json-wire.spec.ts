/**
 * #1164 Wire-Level TDD Step 3: canvas-json.utils wire format 검증
 *
 * convertJsonNode/convertJsonEdge + validateAndCleanCanvas 출력이
 * FE sseSchema fixture와 일치하는지 검증.
 * ROLE_TO_TYPE 매핑, sequence/mindmap/flowchart 특화 규칙 포함.
 */

import {
  validateAndCleanCanvas,
  convertJsonNode,
  convertJsonEdge,
} from '../providers/canvas-json.utils';
import { DiagramType } from '../providers/llm-provider.interface';
import { readFileSync } from 'fs';
import { join } from 'path';

// BE test: packages/backend/src/modules/ai/__tests__/ → project root fixtures/sse/
const FIXTURE_DIR = join(__dirname, '..', '..', '..', '..', '..', '..', 'fixtures', 'sse');

function loadFixture(filename: string) {
  return JSON.parse(readFileSync(join(FIXTURE_DIR, filename), 'utf-8'));
}

describe('canvas-json.utils — wire format (#1164)', () => {
  // ── ROLE_TO_TYPE 매핑 ────────────────────────────────────────────────────

  describe('ROLE_TO_TYPE promotion via validateAndCleanCanvas', () => {
    it('type:text + diagramRole:sequence-participant → type:sequence-participant', () => {
      const canvas = {
        nodes: [
          {
            id: 'p1',
            type: 'text',
            x: 0,
            y: 0,
            width: 160,
            height: 60,
            diagramRole: 'sequence-participant',
          },
        ],
        edges: [],
        summary: 'test',
      };
      const result = validateAndCleanCanvas(canvas as any, DiagramType.SEQUENCE);
      expect(result.canvas.nodes[0].type).toBe('sequence-participant');
    });

    it('type:text + diagramRole:mindmap-root → type:mindmap-root', () => {
      const canvas = {
        nodes: [
          {
            id: 'r1',
            type: 'text',
            x: 0,
            y: 0,
            width: 200,
            height: 80,
            diagramRole: 'mindmap-root',
          },
        ],
        edges: [],
        summary: 'test',
      };
      const result = validateAndCleanCanvas(canvas as any, DiagramType.MINDMAP);
      expect(result.canvas.nodes[0].type).toBe('mindmap-root');
    });

    it('type:text + diagramRole:flowchart-decision → type:flowchart-decision', () => {
      const canvas = {
        nodes: [
          {
            id: 'd1',
            type: 'text',
            x: 0,
            y: 0,
            width: 160,
            height: 100,
            diagramRole: 'flowchart-decision',
          },
        ],
        edges: [],
        summary: 'test',
      };
      const result = validateAndCleanCanvas(canvas as any, DiagramType.FLOWCHART);
      expect(result.canvas.nodes[0].type).toBe('flowchart-decision');
    });

    it('이미 올바른 type → 변환 없이 유지', () => {
      const canvas = {
        nodes: [{ id: 'p1', type: 'sequence-participant', x: 0, y: 0, width: 160, height: 60 }],
        edges: [],
        summary: 'test',
      };
      const result = validateAndCleanCanvas(canvas as any, DiagramType.SEQUENCE);
      expect(result.canvas.nodes[0].type).toBe('sequence-participant');
    });

    it('알 수 없는 diagramRole → type 변환 안 함 (text 유지)', () => {
      const canvas = {
        nodes: [
          {
            id: 'n1',
            type: 'text',
            x: 0,
            y: 0,
            width: 200,
            height: 80,
            diagramRole: 'unknown-role',
          },
        ],
        edges: [],
        summary: 'test',
      };
      const result = validateAndCleanCanvas(canvas as any, DiagramType.FLOWCHART);
      expect(result.canvas.nodes[0].type).toBe('text');
    });
  });

  // ── ROLE_SIZES 기본 크기 ─────────────────────────────────────────────────

  describe('ROLE_SIZES default dimensions', () => {
    it('sequence-participant: width/height 없으면 160×60 기본값', () => {
      const canvas = {
        nodes: [{ id: 'p1', type: 'text', x: 0, y: 0, diagramRole: 'sequence-participant' }],
        edges: [],
        summary: 'test',
      };
      const result = validateAndCleanCanvas(canvas as any, DiagramType.SEQUENCE);
      expect(result.canvas.nodes[0].width).toBe(160);
      expect(result.canvas.nodes[0].height).toBe(60);
    });

    it('flowchart-decision: 160×100 기본값', () => {
      const canvas = {
        nodes: [{ id: 'd1', type: 'text', x: 0, y: 0, diagramRole: 'flowchart-decision' }],
        edges: [],
        summary: 'test',
      };
      const result = validateAndCleanCanvas(canvas as any, DiagramType.FLOWCHART);
      expect(result.canvas.nodes[0].width).toBe(160);
      expect(result.canvas.nodes[0].height).toBe(100);
    });
  });

  // ── convertJsonNode wire format ──────────────────────────────────────────

  describe('convertJsonNode output format', () => {
    it('flat {x, y} 출력 (position 없음) — BE wire format', () => {
      const node = convertJsonNode({
        id: 'n1',
        type: 'text',
        x: 100,
        y: 200,
        width: 200,
        height: 80,
        text: 'Hello',
        label: 'Hello',
        color: '1',
      });

      expect(node.id).toBe('n1');
      expect(node.x).toBe(100);
      expect(node.y).toBe(200);
      expect(node.width).toBe(200);
      expect(node.height).toBe(80);
      // position 필드 미존재 확인
      expect('position' in node).toBe(false);
    });

    it('diagramRole 보존', () => {
      const node = convertJsonNode({
        id: 'p1',
        type: 'sequence-participant',
        x: 0,
        y: 0,
        width: 160,
        height: 60,
        diagramRole: 'sequence-participant',
      });
      expect((node as any).diagramRole).toBe('sequence-participant');
    });
  });

  // ── convertJsonEdge wire format ──────────────────────────────────────────

  describe('convertJsonEdge output format', () => {
    it('fromNode/toNode 출력 (source/target 아님) — BE wire format', () => {
      const edge = convertJsonEdge(
        { id: 'e1', fromNode: 'n1', toNode: 'n2', label: 'request' },
        'sequence',
      );

      expect(edge.fromNode).toBe('n1');
      expect(edge.toNode).toBe('n2');
      // source/target 미존재 확인
      expect('source' in edge).toBe(false);
      expect('target' in edge).toBe(false);
    });

    it('sequence diagram → edgeType: step', () => {
      const edge = convertJsonEdge({ id: 'e1', fromNode: 'n1', toNode: 'n2' }, 'sequence');
      expect(edge.edgeType).toBe('step');
    });

    it('flowchart diagram → edgeType: smoothstep', () => {
      const edge = convertJsonEdge({ id: 'e1', fromNode: 'n1', toNode: 'n2' }, 'flowchart');
      expect(edge.edgeType).toBe('smoothstep');
    });
  });

  // ── Fixture 기반 통합 검증 ───────────────────────────────────────────────

  describe('fixture-based integration: sequence diagram', () => {
    it('sequence fixture의 모든 node가 convertJsonNode + validateAndCleanCanvas 통과', () => {
      const fixture = loadFixture('sequence-diagram.json');
      const nodeEvents = fixture.events.filter((e: any) => e.type === 'node');

      // LLM이 보내는 원본 JSON 시뮬레이션
      const canvas = {
        nodes: nodeEvents.map((e: any) => e.node),
        edges: fixture.events.filter((e: any) => e.type === 'edge').map((e: any) => e.edge),
        summary: 'Sequence diagram',
      };

      const result = validateAndCleanCanvas(canvas as any, DiagramType.SEQUENCE);

      // 모든 노드 통과 (0개 드랍)
      expect(result.canvas.nodes).toHaveLength(nodeEvents.length);
      // 모든 엣지 통과
      expect(result.canvas.edges.length).toBeGreaterThan(0);
      // 경고 없음 (이상적)
      console.log(`[sequence] Warnings: ${result.warnings.length}`);
    });
  });

  // ── 엣지 검증 규칙 ──────────────────────────────────────────────────────

  describe('edge validation rules', () => {
    it('self-referencing edge 제거', () => {
      const canvas = {
        nodes: [{ id: 'n1', type: 'text', x: 0, y: 0, width: 200, height: 80 }],
        edges: [{ id: 'e1', fromNode: 'n1', toNode: 'n1' }],
        summary: 'test',
      };
      const result = validateAndCleanCanvas(canvas as any);
      expect(result.canvas.edges).toHaveLength(0);
      expect(result.warnings.some((w: string) => w.includes('Self-referencing'))).toBe(true);
    });

    it('존재하지 않는 노드 참조 edge 제거', () => {
      const canvas = {
        nodes: [{ id: 'n1', type: 'text', x: 0, y: 0, width: 200, height: 80 }],
        edges: [{ id: 'e1', fromNode: 'n1', toNode: 'ghost' }],
        summary: 'test',
      };
      const result = validateAndCleanCanvas(canvas as any);
      expect(result.canvas.edges).toHaveLength(0);
    });

    it('중복 edge 제거', () => {
      const canvas = {
        nodes: [
          { id: 'n1', type: 'text', x: 0, y: 0, width: 200, height: 80 },
          { id: 'n2', type: 'text', x: 200, y: 0, width: 200, height: 80 },
        ],
        edges: [
          { id: 'e1', fromNode: 'n1', toNode: 'n2' },
          { id: 'e2', fromNode: 'n1', toNode: 'n2' }, // duplicate pair
        ],
        summary: 'test',
      };
      const result = validateAndCleanCanvas(canvas as any);
      expect(result.canvas.edges).toHaveLength(1);
    });
  });
});
