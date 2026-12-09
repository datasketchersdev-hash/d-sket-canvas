/**
 * Tests for data transformers
 */

import { describe, it, expect } from 'vitest';
import type { CanvasNode } from '@/types/canvas';
import {
  transformNodeFromBackend,
  transformEdgeFromBackend,
  transformDiagramType,
  transformTransactionType,
  toJSONCanvasNode,
  toJSONCanvasEdge,
  fromJSONCanvasNode,
  fromJSONCanvasEdge,
  smartTransformNode,
  smartTransformEdge,
  needsNodeTransformation,
  needsEdgeTransformation,
  type BackendNodeDto,
  type BackendEdgeDto,
} from '../transformers';

describe('Data Transformers', () => {
  it('round-trips a committed agenda card with its conversation and AI insight', () => {
    const node: BackendNodeDto = {
      id: 'meeting-agenda:session:topic:insight',
      type: 'text', x: 40, y: 80, width: 400, height: 40,
      text: '출시 일정', label: '출시 일정',
      meetingAgenda: {
        kind: 'insight', tone: 'violet',
        note: {
          implication: '일정과 승인 조건을 함께 확인할 필요가 있습니다.',
          rationale: '승인 뒤에 출시를 결정합니다.',
          question: '승인 담당자는 누구인가요?',
          refs: ['turn-1'],
        },
      },
      speakerTurns: [
        { id: 'turn-1', startMs: 800, speakerId: 's1', speakerName: '민수', text: '승인된 뒤 공개합니다.' },
      ],
    };
    const assertSaved = (load: (dto: BackendNodeDto) => CanvasNode) => {
      const loaded = load(node);
      const saved = JSON.parse(JSON.stringify(toJSONCanvasNode({
        ...loaded, position: { x: 140, y: 90 },
      })));
      expect(saved).toEqual({ ...node, x: 140, y: 90 });
    };
    assertSaved(transformNodeFromBackend);
    assertSaved(fromJSONCanvasNode);
  });

  it('keeps meeting provenance and relations during a normal canvas load and save', () => {
    const node = {
      id: 'decision', type: 'flowchart-decision' as const, x: 20, y: 30, width: 210, height: 110,
      role: 'decision', diagramRole: 'decision', depth: 2, mindmapLevel: 'leaf' as const,
      sourceTranscriptIds: ['saved-transcript'], sourceQuote: '금요일에 공개합니다', status: 'closed',
      speakerTurns: [{ id: 'saved-transcript', startMs: 4200, speakerId: 's1', speakerName: '화자 1', text: '금요일에 공개합니다' }],
      text: '공개 확정',
    };
    const edge = { id: 'relation', fromNode: 'agenda', toNode: 'decision', relation: 'parent-child', diagramMode: 'decision-tree' };
    expect(toJSONCanvasNode(smartTransformNode(node))).toEqual(node);
    expect(toJSONCanvasNode(fromJSONCanvasNode(node))).toEqual(node);
    expect(JSON.parse(JSON.stringify(toJSONCanvasEdge(smartTransformEdge(edge))))).toEqual(edge);
    expect(JSON.parse(JSON.stringify(toJSONCanvasEdge(fromJSONCanvasEdge(edge))))).toEqual(edge);
  });

  describe('transformNodeFromBackend', () => {
    it('should transform backend node DTO to React Flow format', () => {
      const backendNode: BackendNodeDto = {
        id: 'node-1',
        type: 'text',
        x: 100,
        y: 200,
        width: 150,
        height: 80,
        color: '1',
        text: 'Hello World',
        label: 'Test Node',
      };

      const result = transformNodeFromBackend(backendNode);

      expect(result.id).toBe('node-1');
      expect(result.type).toBe('text');
      expect(result.position).toEqual({ x: 100, y: 200 });
      expect(result.width).toBe(150);
      expect(result.height).toBe(80);
      expect(result.data.type).toBe('text');
      expect(result.data.color).toBe('1');
      expect(result.data.text).toBe('Hello World');
      expect(result.data.label).toBe('Test Node');
    });

    it('should default to text type when type is not provided', () => {
      const backendNode: BackendNodeDto = {
        id: 'node-2',
        x: 0,
        y: 0,
      };

      const result = transformNodeFromBackend(backendNode);

      expect(result.type).toBe('text');
      expect(result.data.type).toBe('text');
    });

    it('should apply diagramRole-based size for flowchart-end node (#57)', () => {
      const backendNode: BackendNodeDto = {
        id: 'end-1',
        type: 'flowchart-end',
        x: 300,
        y: 400,
        width: 200,
        height: 80,
        diagramRole: 'flowchart-end',
      };

      const result = transformNodeFromBackend(backendNode);

      // Should override generic 200x80 default with role-specific 120x48
      expect(result.width).toBe(120);
      expect(result.height).toBe(48);
    });

    it('should apply diagramRole-based size for flowchart-start node (#57)', () => {
      const backendNode: BackendNodeDto = {
        id: 'start-1',
        type: 'flowchart-start',
        x: 0,
        y: 0,
        diagramRole: 'flowchart-start',
      };

      const result = transformNodeFromBackend(backendNode);

      expect(result.width).toBe(120);
      expect(result.height).toBe(48);
    });

    it('should apply diagramRole-based size for flowchart-decision node (#57)', () => {
      const backendNode: BackendNodeDto = {
        id: 'dec-1',
        type: 'flowchart-decision',
        x: 100,
        y: 200,
        width: 200,
        height: 80,
        diagramRole: 'flowchart-decision',
      };

      const result = transformNodeFromBackend(backendNode);

      expect(result.width).toBe(160);
      expect(result.height).toBe(100);
    });

    it('should keep explicit non-default size when diagramRole is set (#57)', () => {
      const backendNode: BackendNodeDto = {
        id: 'custom-1',
        type: 'flowchart-end',
        x: 0,
        y: 0,
        width: 250,
        height: 60,
        diagramRole: 'flowchart-end',
      };

      const result = transformNodeFromBackend(backendNode);

      // 250x60 is not the generic default (200x80), so respect it
      expect(result.width).toBe(250);
      expect(result.height).toBe(60);
    });

    it('should handle locked node with lockedBy', () => {
      const backendNode: BackendNodeDto = {
        id: 'node-3',
        x: 50,
        y: 50,
        locked: true,
        lockedBy: {
          userId: 'user-1',
          userName: 'John Doe',
        },
      };

      const result = transformNodeFromBackend(backendNode);

      expect(result.data.locked).toBe(true);
      expect(result.data.lockedBy).toEqual({
        userId: 'user-1',
        userName: 'John Doe',
      });
    });
  });

  describe('transformEdgeFromBackend', () => {
    it('should transform backend edge DTO to React Flow format', () => {
      const backendEdge: BackendEdgeDto = {
        id: 'edge-1',
        fromNode: 'node-1',
        toNode: 'node-2',
        fromSide: 'right',
        toSide: 'left',
        fromEnd: 'none',
        toEnd: 'arrow',
        color: '#000000',
        label: 'Connection',
      };

      const result = transformEdgeFromBackend(backendEdge);

      expect(result.id).toBe('edge-1');
      expect(result.source).toBe('node-1');
      expect(result.target).toBe('node-2');
      expect(result.sourceHandle).toBe('right');
      expect(result.targetHandle).toBe('left');
      expect(result.data?.fromEnd).toBe('none');
      expect(result.data?.toEnd).toBe('arrow');
      expect(result.data?.color).toBe('#000000');
      expect(result.label).toBe('Connection');
    });

    it('should handle minimal edge data', () => {
      const backendEdge: BackendEdgeDto = {
        id: 'edge-2',
        fromNode: 'a',
        toNode: 'b',
      };

      const result = transformEdgeFromBackend(backendEdge);

      expect(result.id).toBe('edge-2');
      expect(result.source).toBe('a');
      expect(result.target).toBe('b');
      expect(result.type).toBe('default');
    });
  });

  describe('transformDiagramType', () => {
    it('should transform standard diagram types', () => {
      expect(transformDiagramType('flowchart')).toBe('flowchart');
      expect(transformDiagramType('mindmap')).toBe('mindmap');
      expect(transformDiagramType('erd')).toBe('erd');
      expect(transformDiagramType('sequence')).toBe('sequence');
    });

    it('should transform orgchart from various formats', () => {
      expect(transformDiagramType('org_chart')).toBe('orgchart');
      expect(transformDiagramType('orgchart')).toBe('orgchart');
      expect(transformDiagramType('ORG_CHART')).toBe('orgchart');
    });

    it('should return custom for unknown types', () => {
      expect(transformDiagramType('unknown')).toBe('custom');
      expect(transformDiagramType('')).toBe('custom');
    });
  });

  describe('JSON Canvas node round-trip', () => {
    const makeNode = (
      type: CanvasNode['data']['type'],
      data: Partial<CanvasNode['data']>,
    ): CanvasNode => ({
      id: `${type}-1`,
      type,
      position: { x: 10, y: 20 },
      data: {
        type,
        ...data,
      },
      width: 160,
      height: 80,
    });

    it('preserves sequence participant text and participant fields', () => {
      const node = makeNode('sequence-participant', {
        text: 'API Server',
        participantName: 'API Server',
        participantType: 'system',
      });

      const json = toJSONCanvasNode(node);
      const result = fromJSONCanvasNode(json);

      expect(json.text).toBe('API Server');
      expect(json.participantName).toBe('API Server');
      expect(json.participantType).toBe('system');
      expect(result.data.text).toBe('API Server');
      expect(result.data.participantName).toBe('API Server');
      expect(result.data.participantType).toBe('system');
    });

    it('preserves mindmap node text', () => {
      const node = makeNode('mindmap-root', {
        text: 'Project Plan',
      });

      const result = fromJSONCanvasNode(toJSONCanvasNode(node));

      expect(result.type).toBe('mindmap-root');
      expect(result.data.text).toBe('Project Plan');
    });

    it('preserves flowchart node text', () => {
      const node = makeNode('flowchart-process', {
        text: 'Validate request',
      });

      const result = fromJSONCanvasNode(toJSONCanvasNode(node));

      expect(result.type).toBe('flowchart-process');
      expect(result.data.text).toBe('Validate request');
    });
  });

  describe('transformTransactionType', () => {
    it('should transform standard transaction types', () => {
      expect(transformTransactionType('purchase')).toBe('purchase');
      expect(transformTransactionType('usage')).toBe('usage');
      expect(transformTransactionType('refund')).toBe('refund');
      expect(transformTransactionType('bonus')).toBe('bonus');
    });

    it('should transform new transaction types', () => {
      expect(transformTransactionType('deduction')).toBe('deduction');
      expect(transformTransactionType('addition')).toBe('addition');
      expect(transformTransactionType('subscription')).toBe('subscription');
      expect(transformTransactionType('expired')).toBe('expired');
    });

    it('should return usage for unknown types', () => {
      expect(transformTransactionType('unknown')).toBe('usage');
    });
  });

  describe('needsNodeTransformation', () => {
    it('should return true for backend format (x/y coordinates)', () => {
      expect(needsNodeTransformation({ id: '1', x: 100, y: 200 })).toBe(true);
    });

    it('should return false for React Flow format (position object)', () => {
      expect(needsNodeTransformation({ id: '1', position: { x: 100, y: 200 } })).toBe(false);
    });

    it('should return false for null/undefined', () => {
      expect(needsNodeTransformation(null)).toBe(false);
      expect(needsNodeTransformation(undefined)).toBe(false);
    });
  });

  describe('needsEdgeTransformation', () => {
    it('should return true for backend format (fromNode/toNode)', () => {
      expect(needsEdgeTransformation({ id: '1', fromNode: 'a', toNode: 'b' })).toBe(true);
    });

    it('should return false for React Flow format (source/target)', () => {
      expect(needsEdgeTransformation({ id: '1', source: 'a', target: 'b' })).toBe(false);
    });

    it('should return false for null/undefined', () => {
      expect(needsEdgeTransformation(null)).toBe(false);
      expect(needsEdgeTransformation(undefined)).toBe(false);
    });
  });

  describe('smartTransformNode', () => {
    it('should transform backend format', () => {
      const backendNode = { id: 'n1', x: 10, y: 20 };
      const result = smartTransformNode(backendNode);

      expect(result.position).toEqual({ x: 10, y: 20 });
    });

    it('should pass through React Flow format unchanged', () => {
      const reactFlowNode = {
        id: 'n1',
        type: 'text',
        position: { x: 10, y: 20 },
        data: { type: 'text' },
        width: 200,
        height: 100,
      };
      const result = smartTransformNode(reactFlowNode);

      expect(result).toBe(reactFlowNode);
    });
  });

  describe('smartTransformEdge', () => {
    it('should transform backend format', () => {
      const backendEdge = { id: 'e1', fromNode: 'a', toNode: 'b' };
      const result = smartTransformEdge(backendEdge);

      expect(result.source).toBe('a');
      expect(result.target).toBe('b');
    });

    it('should pass through React Flow format unchanged', () => {
      const reactFlowEdge = { id: 'e1', source: 'a', target: 'b' };
      const result = smartTransformEdge(reactFlowEdge);

      expect(result).toBe(reactFlowEdge);
    });
  });
});
