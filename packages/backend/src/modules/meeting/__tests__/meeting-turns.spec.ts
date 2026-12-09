import { applyMeetingGraphChange } from '../structuring/meeting-graph-change';
import { discussionResult, resolveTurnReferences, sourceExcerpt, transcriptForModel } from '../structuring/meeting-turns';
import type { StructuringResult } from '../structuring/structuring-strategy.interface';

it('orders topics by speech, appends a reply to an existing topic and retains unclassified opinions', () => {
  const turns = ['안녕하세요.', '첫 주제', '둘째 주제', '정정', '다른 의견'].map((text, i) => ({
    id: `id-${i}`, startMs: 1000 * i, text, speakerId: null, speakerName: null,
  }));
  const result = discussionResult({ topics: [
    { title: '둘째 주제', turns: ['T3'] },
    { title: '첫 주제', turns: ['T2', 'T2', 'T90'] },
    { title: '이전 주제', existing: 'N1', turns: ['T4'] },
  ], ignored: ['T1', 'T5'] }, turns, [{ id: 'stored-topic', label: '이전 주제' }], '회의 발언');
  expect(result.additions.map(item => [item.data.label, item.data.sourceTranscriptIds])).toEqual([
    ['첫 주제', ['id-1']], ['둘째 주제', ['id-2']], ['다른 의견', ['id-4']],
  ]);
  expect(result.modifications).toEqual([{ id: 'stored-topic', updates: { sourceTranscriptIds: ['id-3'] } }]);
});

it('attaches an uncited sentence ending to its uniquely matching action and leaves a standalone greeting in the transcript', () => {
  const turns = ['금요일입니다.', '결제 점검은', '민수가 목요일까지 끝냅니다. 지원팀은', '감사합니다.'].map((text, i) => ({
    id: `t${i}`, startMs: i * 4000, text, speakerName: '서연', speakerId: 'speaker',
  }));
  const result: StructuringResult = { detectedStrategy: 'decision-tree', additions: [
    { id: 'launch', type: 'node', data: { label: '제품 공개', sourceTranscriptIds: ['T1'] } },
    { id: 'payment', type: 'node', data: { label: '결제 점검', text: '민수가 목요일까지 결제 점검을 끝냅니다.', sourceTranscriptIds: ['T2'] } },
  ], modifications: [], removals: [] };
  resolveTurnReferences(result, turns, '관련 발언');
  expect(result.additions).toHaveLength(2);
  expect(result.additions[1]!.data.sourceTranscriptIds).toEqual(['t1', 't2']);
});

it('routes chronological links from the actual bottom to the next top after the original layout is replaced', () => {
  const turns = ['첫 단계는 음향 점검입니다.', '다음 단계는 관객 입장입니다. 음향 점검이 끝나야 관객 입장을 시작합니다.']
    .map((text, i) => ({ id: String(i), startMs: i * 4000, text, speakerName: null, speakerId: null }));
  const result = discussionResult({ topics: [{ title: '순서', turns: ['T1', 'T2'] }] }, turns, [], '회의 발언');
  const link = result.additions.find(item => item.type === 'edge')!;
  Object.assign(link.data, { fromSide: 'top', toSide: 'bottom' });
  const empty = { nodes: [], edges: [] };
  const graph = applyMeetingGraphChange({ current: empty, baseline: empty, result, turns, chronological: true,
    ownedNodeIds: new Set(), ownedEdgeIds: new Set() });
  expect(graph.nodes).toHaveLength(2);
  expect(graph.edges[0]).toMatchObject({ fromNode: graph.nodes[0]!.id, toNode: graph.nodes[1]!.id, fromSide: 'bottom', toSide: 'top' });
  expect(graph.nodes[1]!.y).toBeGreaterThan(graph.nodes[0]!.y + graph.nodes[0]!.height);
});

it('declines an invented quote and an excerpt that loses the test threshold or its uncertainty', () => {
  const turn = { id: 'x', text: '온도가 8도 이상이면 입고는 아직 확정할 수 없습니다.', startMs: 0, speakerId: null, speakerName: null };
  expect(sourceExcerpt(turn, '입고', '입고 확정')).toBeUndefined();
  expect(sourceExcerpt(turn, '입고', '입고는 아직 확정할 수 없습니다')).toBeUndefined();
});

it('restores a truncated modifier from the same cited noun phrase', () => {
  const turns = [{ id: 'x', startMs: 0, text: '배관에서 물이 흐르는 소리가 들렸습니다.', speakerName: null, speakerId: null }];
  const result = discussionResult({ topics: [{ title: '물 흐르 소리', turns: ['T1'] }] }, turns, [], '회의 발언');
  expect(result.additions[0]?.data.label).toBe('물이 흐르는 소리');
});

it('keeps different speakers on the same topic across a correction, a retry and an unattributed turn', () => {
  const a = { id: 'a', startMs: 100, text: '지은님에게 검토를 부탁하죠.', speakerId: 'min', speakerName: '민수' };
  const b = { id: 'b', startMs: 300, text: '제가 금요일에 검토할게요.', speakerId: 'ji', speakerName: '지은' };
  const c = { id: 'c', startMs: 200, text: '일정부터 확인합시다.', speakerId: null, speakerName: null };
  const result: StructuringResult = {
    detectedStrategy: 'hybrid', additions: [{ id: 'topic', type: 'node', data: {
      label: '검토 일정', sourceTranscriptIds: ['T2', 'T1', 'made-up'], speakerTurns: [{ speakerName: '모델이 만든 이름' }],
    } }], modifications: [], removals: [],
  };
  expect(transcriptForModel('회의', [a, b])).toContain('"ref":"T1"');
  resolveTurnReferences(result, [a, b]);
  const options = { ownedNodeIds: new Set(['topic']), ownedEdgeIds: new Set<string>() };
  const empty = { nodes: [], edges: [] };
  const graph = applyMeetingGraphChange({ ...options, result, current: empty, baseline: empty, turns: [a, b] });
  expect(graph.nodes[0]?.speakerTurns).toEqual([a, b]);
  const update: StructuringResult = { detectedStrategy: 'hybrid', additions: [], removals: [],
    modifications: [{ id: 'topic', updates: { text: '검토 일정 확인', sourceTranscriptIds: ['T1', 'T2'] } }] };
  resolveTurnReferences(update, [c, b]);
  const updated = applyMeetingGraphChange({ ...options, result: update, current: graph, baseline: graph, turns: [c, b] });
  expect(updated.nodes[0]?.speakerTurns).toEqual([a, c, b]);
  expect(applyMeetingGraphChange({ ...options, result: update, current: updated, baseline: updated, turns: [c, b] })
    .result.modifications).toEqual([]);
});
