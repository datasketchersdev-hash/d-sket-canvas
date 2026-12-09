import type { CanvasEdge, CanvasNode } from '../../../entities/canvas.entity';
import { applyMeetingGraphChange } from '../structuring/meeting-graph-change';
import type { StructuringResult } from '../structuring/structuring-strategy.interface';

const node = (id: string, overrides: Partial<CanvasNode> = {}): CanvasNode => ({
  id, type: 'text', x: 0, y: 0, width: 100, height: 60, text: id, ...overrides,
});
const edge = (id: string, fromNode: string, toNode: string): CanvasEdge => ({ id, fromNode, toNode });
const decision = (patch: Partial<StructuringResult> = {}): StructuringResult => ({
  additions: [], modifications: [], removals: [], detectedStrategy: 'decision-tree', ...patch,
});

describe('applyMeetingGraphChange', () => {
  it('adds valid JSON Canvas elements, with session IDs, edge endpoint aliases and a clear placement', () => {
    const manual = node('manual');
    const prior = node('meeting-1-0-root', { x: 0, y: 300 });
    const current = { nodes: [manual, prior], edges: [] };
    const output = applyMeetingGraphChange({
      current,
      baseline: current,
      additionPrefix: 'meeting-1-1-',
      ownedNodeIds: new Set([prior.id]),
      ownedEdgeIds: new Set(),
      result: decision({ additions: [
        { id: 'link', type: 'edge', data: { source: prior.id, target: 'new', relation: 'parent-child' } },
        { id: 'new', type: 'node', data: {
          id: 'spoofed-id', type: 'default', label: '초대 대상 확정', role: 'decision', depth: 3, status: 'confirmed',
          position: { x: 0, y: 0 }, width: 1.0, height: 72, selected: true,
          sourceTranscriptIds: ['transcript-1', 37], sourceQuote: '30명을 초대합니다.',
        } },
        { id: 'new', type: 'node', data: { label: 'duplicate node' } },
        { id: 'link', type: 'edge', data: { fromNode: 'new', toNode: prior.id } },
        { id: 'dangling', type: 'edge', data: { fromNode: 'new', toNode: 'missing' } },
        { id: 'self-loop', type: 'edge', data: { fromNode: 'new', toNode: 'new' } },
        { id: 'manual-link', type: 'edge', data: { source: 'new', target: manual.id } },
      ] }),
    });

    expect(output.nodes).toEqual([manual, prior, {
      id: 'meeting-1-1-new', type: 'flowchart-decision', text: '초대 대상 확정', label: '초대 대상 확정',
      role: 'decision', diagramRole: 'decision', depth: 3, status: 'confirmed', x: 140, y: 0, width: 1, height: 72,
      sourceTranscriptIds: ['transcript-1'], sourceQuote: '30명을 초대합니다.',
    }]);
    expect(output.edges).toEqual([{
      id: 'meeting-1-1-link', fromNode: prior.id, toNode: 'meeting-1-1-new',
      edgeType: 'smoothstep', toEnd: 'arrow', relation: 'parent-child',
    }]);
    expect(output.result.additions).toEqual([
      { id: 'meeting-1-1-new', type: 'node', data: { ...output.nodes[2], position: { x: 140, y: 0 } } },
      { id: 'meeting-1-1-link', type: 'edge', data: {
        ...output.edges[0], source: prior.id, target: 'meeting-1-1-new',
      } },
    ]);
    expect(current).toEqual({ nodes: [manual, prior], edges: [] });
  });

  it.each(['mindmap-root', 'mindmap-branch', 'mindmap-leaf', 'flowchart-start', 'flowchart-process', 'flowchart-end'])(
    'uses the %s shape when the model names it as a role',
    role => {
      const current = { nodes: [], edges: [] };
      const output = applyMeetingGraphChange({
        current, baseline: current,
        ownedNodeIds: new Set(), ownedEdgeIds: new Set(),
        result: decision({ additions: [{ id: 'new', type: 'node', data: { label: '다음 단계', diagramRole: role } }] }),
      });

      expect(output.nodes[0]).toEqual(expect.objectContaining({ type: role, diagramRole: role }));
    },
  );

  it('preserves edited targets and manual links when merging removals and modifications', () => {
    const edited = node('edited');
    const linked = node('linked');
    const removable = node('removable');
    const userNode = node('manual');
    const updated = node('updated');
    const editedEdge = edge('edited-edge', 'linked', 'updated');
    const ownedIncident = edge('owned-incident', 'removable', 'updated');
    const manualIncident = edge('manual-incident', 'linked', 'manual');
    const baseline = { nodes: [edited, linked, removable, userNode, updated], edges: [editedEdge, ownedIncident] };
    const current = {
      nodes: [{ ...edited, text: '사용자 수정' }, linked, removable, userNode, updated],
      edges: [{ ...editedEdge, label: '사용자 수정' }, ownedIncident, manualIncident],
    };

    const output = applyMeetingGraphChange({
      current, baseline,
      ownedNodeIds: new Set(['edited', 'linked', 'updated', 'removable']),
      ownedEdgeIds: new Set(['edited-edge', 'owned-incident']),
      result: decision({
        removals: ['edited', 'linked', 'removable', 'manual', 'edited-edge', 'manual-incident'],
        modifications: [
          { id: 'edited', updates: { text: 'AI 수정' } },
          { id: 'manual', updates: { text: 'AI 수정' } },
          { id: 'updated', updates: { id: 'replacement', type: 'file', x: 500, data: { label: '담당 확정' } } },
          { id: 'edited-edge', updates: { label: 'AI 수정' } },
        ],
      }),
    });

    expect(output.nodes).toEqual([current.nodes[0], linked, userNode, { ...updated, label: '담당 확정', text: '담당 확정' }]);
    expect(output.edges).toEqual([current.edges[0], manualIncident]);
    expect(output.result.removals).toEqual(['owned-incident', 'removable']);
    expect(output.result.modifications).toEqual([{ id: 'updated', updates: { label: '담당 확정', text: '담당 확정' } }]);
  });

  it('preserves accepted legacy IDs and rejects colliding additions during a retry', () => {
    const legacy = node('legacy', { text: '사용자가 수정한 명칭' });
    const current = { nodes: [legacy], edges: [] };
    const output = applyMeetingGraphChange({
      current,
      baseline: current,
      ownedNodeIds: new Set(['legacy']),
      ownedEdgeIds: new Set(),
      result: decision({ additions: [
        { id: 'legacy', type: 'node', data: { label: '오래된 명칭' } },
        { id: 'second', type: 'node', data: { text: '작업', x: 300, y: 100, width: -2, height: 0.3 } },
        { id: 'legacy', type: 'edge', data: { source: 'legacy', target: 'second' } },
        { id: 'next', type: 'edge', data: { source: 'legacy', target: 'second', diagramMode: 'decision-tree' } },
      ] }),
    });

    expect(output.nodes[0]).toEqual(legacy);
    expect(output.nodes[1]).toEqual(expect.objectContaining({ id: 'second', x: 300, y: 100 }));
    expect(output.nodes[1]!.width).toBeGreaterThanOrEqual(1);
    expect(output.nodes[1]!.height).toBeGreaterThanOrEqual(1);
    expect(output.edges).toEqual([{
      id: 'next', fromNode: 'legacy', toNode: 'second', toEnd: 'arrow',
      edgeType: 'smoothstep', diagramMode: 'decision-tree',
    }]);
    expect(output.result.additions.map(item => item.id)).toEqual(['second', 'next']);
  });

  it('allows an unchanged owned edge to point to a newly accepted meeting node', () => {
    const current = {
      nodes: [node('root'), node('child', { y: 110 })],
      edges: [edge('link', 'root', 'child')],
    };
    const output = applyMeetingGraphChange({
      current, baseline: current,
      additionPrefix: 'meeting-1-1-',
      ownedNodeIds: new Set(['root', 'child']),
      ownedEdgeIds: new Set(['link']),
      result: decision({
        additions: [{ id: 'new', type: 'node', data: { text: '다음 작업' } }],
        modifications: [{ id: 'link', updates: { target: 'new', data: { label: '다음' } } }],
      }),
    });

    expect(output.edges).toEqual([{ id: 'link', fromNode: 'root', toNode: 'meeting-1-1-new', label: '다음' }]);
    expect(output.result.modifications).toEqual([{ id: 'link', updates: {
      fromNode: 'root', toNode: 'meeting-1-1-new', source: 'root', target: 'meeting-1-1-new', label: '다음',
    } }]);
  });
});
