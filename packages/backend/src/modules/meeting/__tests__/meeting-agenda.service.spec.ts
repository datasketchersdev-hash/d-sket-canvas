import type { DataSource } from 'typeorm';
import type { Canvas, CanvasEdge, CanvasNode } from '../../../entities/canvas.entity';
import { MeetingStatus, type MeetingAgenda } from '../../../entities/meeting-session.entity';
import type { CanvasService } from '../../canvas/canvas.service';
import { MeetingAgendaService } from '../meeting-agenda.service';
import type { MeetingService } from '../meeting.service';
import type { AnthropicStructuringProvider } from '../structuring/anthropic-structuring.provider';

function trackTransactions<T>(manager: T) {
  let active = 0;
  return {
    active: () => active,
    transaction: async <R>(run: (value: T) => Promise<R>) => {
      active++;
      try { return await run(manager); }
      finally { active--; }
    },
  };
}

function setup() {
  let stored: MeetingAgenda | null = null;
  const repo = {
    findOne: jest.fn(async () => ({ agendaDiagram: stored })),
    findOneOrFail: jest.fn(async () => ({ agendaDiagram: stored })),
    update: jest.fn(async (_id: string, change: { agendaDiagram: MeetingAgenda }) => {
      stored = change.agendaDiagram;
    }),
  };
  const manager = { query: jest.fn(), getRepository: () => repo };
  const transactions = trackTransactions(manager);
  const dataSource = { getRepository: () => repo, transaction: transactions.transaction };
  const getTranscripts = jest.fn(async () => [
    { id: 'turn-one', startMs: 0, text: '소득 공백을 고려해 정년 상향을 논의합니다.', speakerName: '서연' },
    { id: 'turn-two', startMs: 8000, text: '별도로 탄소중립 목표를 검토합니다.', speakerName: '수진' },
  ]);
  const meetings = {
    getSession: jest.fn(async () => ({ canvasId: 'canvas', language: 'ko' })),
    requireCanvasAccess: jest.fn(),
    getTranscripts,
  };
  const generateAgenda = jest.fn(async () => JSON.stringify({ topics: [
    {
      label: '정년 상향', refs: ['T1'], details: [
        { label: '소득 공백', refs: ['T1'], relation: '논의 배경', direction: 'in' },
        { label: '없는 발언', refs: ['T90'], relation: '우려', direction: 'out' },
      ],
      insight: { implication: '임금도 검토할 필요가 있습니다.', rationale: '소득 공백을 논의했습니다.',
        question: '임금 조건은 어떻게 정해질까요?', refs: ['T1'] },
    },
    { label: '탄소중립', refs: ['T2'], details: [] },
  ] }));
  const canvases = { commitGraph: jest.fn() };
  const replica = () => new MeetingAgendaService(dataSource as unknown as DataSource, meetings as unknown as MeetingService,
    { generateAgenda } as unknown as AnthropicStructuringProvider, canvases as unknown as CanvasService);
  return { service: replica(), replica, repo, generateAgenda, getTranscripts, canvases, transactions };
}

it('saves the agenda separately, returns cached input and discards references outside the meeting', async () => {
  const { service, repo, generateAgenda, canvases } = setup();
  const diagram = await service.generate('session', 'editor');
  expect(diagram.topics).toHaveLength(2);
  expect(diagram.topics[0]?.details).toEqual([
    { id: expect.any(String), label: '소득 공백', relation: '논의 배경', direction: 'in', refs: ['turn-one'] },
  ]);
  expect(diagram.topics[0]?.insight?.refs).toEqual(['turn-one']);
  expect(await service.get('session', 'viewer')).toEqual(diagram);
  expect(await service.generate('session', 'editor')).toEqual(diagram);
  expect(generateAgenda).toHaveBeenCalledTimes(1);
  expect(repo.update).toHaveBeenCalledTimes(1);
  expect(canvases.commitGraph).not.toHaveBeenCalled();
  expect(diagram.canvasVersion).toBeUndefined();
});

it('leaves the last saved agenda available when generating a new one fails', async () => {
  const { service, repo, generateAgenda, getTranscripts } = setup();
  const previous = await service.generate('session', 'editor');
  getTranscripts.mockResolvedValueOnce([{ id: 'turn-three', startMs: 0, text: '새 발언입니다.', speakerName: '수진' }]);
  generateAgenda.mockRejectedValueOnce(new Error('Connection error'));
  await expect(service.generate('session', 'editor')).rejects.toMatchObject({ status: 503 });
  expect(await service.get('session', 'viewer')).toEqual(previous);
  expect(repo.update).toHaveBeenCalledTimes(1);
});

it('releases the manual agenda transaction during inference and rejects a stale draft', async () => {
  const { service, replica, repo, generateAgenda, getTranscripts, transactions } = setup();
  let resolveFirst!: (raw: string) => void;
  let modelStarted!: () => void;
  const started = new Promise<void>(resolve => { modelStarted = resolve; });
  generateAgenda.mockImplementationOnce(() => new Promise(resolve => {
    resolveFirst = resolve;
    modelStarted();
  }));
  const slow = service.generate('session', 'editor');
  await started;
  const connectionsDuringInference = transactions.active();
  getTranscripts.mockResolvedValueOnce([{ id: 'latest', startMs: 12000, text: '최신 논의입니다.', speakerName: '서연' }]);
  generateAgenda.mockResolvedValueOnce(JSON.stringify({ topics: [{ label: '최신 논의', refs: ['T1'], details: [] }] }));
  const newer = await replica().generate('session', 'editor');
  resolveFirst(JSON.stringify({ topics: [{ label: '이전 논의', refs: ['T1'], details: [] }] }));

  expect(connectionsDuringInference).toBe(0);
  await expect(slow).rejects.toMatchObject({ status: 409 });
  expect(await service.get('session', 'viewer')).toEqual(newer);
  expect(repo.update).toHaveBeenCalledTimes(1);
});

it('preserves valid references when a live agenda cites more than twelve utterances', async () => {
  const { service, generateAgenda, getTranscripts } = setup();
  const turns = Array.from({ length: 18 }, (_, index) => ({
    id: `turn-${index + 1}`, startMs: index * 4000, text: '기후 대응 논의', speakerName: '서연',
  }));
  getTranscripts.mockResolvedValueOnce(turns);
  generateAgenda.mockResolvedValueOnce(JSON.stringify({ topics: [{
    label: '기후 대응', details: [],
    refs: [...turns.map((_, index) => `T${index + 1}`), 'T1', 'T90'],
  }] }));

  const diagram = await service.generate('session', 'editor');
  expect(diagram.topics[0]?.refs).toEqual(turns.map(turn => turn.id));
});

function setupLive() {
  const turns = [
    { id: 'early', text: '금요일에 배포하면 좋겠습니다.', speakerName: '서연' },
    { id: 'other', text: '고객 문서를 정리합시다.', speakerName: '지민' },
  ];
  let stored: MeetingAgenda | null = null;
  let status = MeetingStatus.ACTIVE;
  const manualNode: CanvasNode = { id: 'manual', type: 'text', x: 10, y: 10, width: 100, height: 60, text: '직접 입력' };
  type Graph = Pick<Canvas, 'nodes' | 'edges'>;
  type GraphState = Graph & { version: number };
  type AgendaWrite = { agendaDiagram: MeetingAgenda; diagramSnapshot?: Graph };
  let canvas: GraphState = { version: 1, nodes: [manualNode], edges: [] };
  const options = { agendaMode: true };
  const repo = {
    findOne: jest.fn(async () => ({
      id: 'session', canvasId: 'canvas', hostUserId: 'host', agendaDiagram: stored, options, language: 'ko', status,
    })),
    update: jest.fn(async (_id: string, change: AgendaWrite) => { stored = change.agendaDiagram; }),
  };
  const manager = {
    getRepository: () => repo,
    query: jest.fn(async (sql: string, [, processed, limit]: [string, string[]?, number?]) => {
      if (!processed) return [];
      if (sql.includes('NOT (id')) return turns.filter(turn => !processed.includes(turn.id)).slice(0, limit);
      const matching = turns.filter(turn => processed.includes(turn.id)).reverse();
      return sql.includes('LIMIT 4') ? matching.slice(0, 4) : matching;
    }),
  };
  const query = jest.fn(async (sql: string, params: [string, string[]?, number?]) => sql.startsWith('SELECT id, text')
    ? manager.query(sql, params) : [{ id: 'session' }]);
  const transactions = trackTransactions(manager);
  const dataSource = { query, getRepository: () => repo, transaction: transactions.transaction };
  const meetings = {
    getSession: jest.fn(async () => ({ canvasId: 'canvas', options })),
    requireCanvasAccess: jest.fn(),
  };
  const generateAgenda = jest.fn(async (_system: string, _input: string) => JSON.stringify({ topics: [
    { label: '배포 일정', refs: ['T1'], details: [
      { label: '서연은 금요일 제안', refs: ['T1'], relation: '제안', direction: 'out' },
    ] },
    { label: '고객 문서 정리', refs: ['T2'], details: [], routing: 'independent' },
  ] }));
  const beforeGraphCommit = jest.fn(async () => {});
  const commitGraph = jest.fn(async (
    _canvasId: string, _userId: string,
    prepare: (
      state: GraphState, tx: { getRepository: () => { findOne: typeof repo.findOne; update: (_id: string, change: AgendaWrite) => Promise<void> } },
    ) => Promise<{ value: unknown; graph?: Graph }>,
    _lock?: string,
  ) => {
    let sessionWrite: AgendaWrite | undefined;
    const prepared = await prepare(canvas, { getRepository: () => ({
      findOne: repo.findOne,
      update: async (_id, change) => { sessionWrite = change; },
    }) });
    await beforeGraphCommit();
    if (prepared.graph) canvas = { ...prepared.graph, version: canvas.version + 1 };
    if (sessionWrite) await repo.update('session', sessionWrite);
    return { value: prepared.value, version: canvas.version };
  });
  const replica = () => new MeetingAgendaService(dataSource as unknown as DataSource, meetings as unknown as MeetingService,
    { generateAgenda } as unknown as AnthropicStructuringProvider, { commitGraph } as unknown as CanvasService);
  const editCanvas = (edit: (current: GraphState) => Graph) => {
    canvas = { ...edit(canvas), version: canvas.version + 1 };
  };
  return {
    service: replica(), replica, turns, repo, generateAgenda, query, commitGraph, beforeGraphCommit, editCanvas, manualNode, transactions,
    readCanvas: () => canvas, endMeeting: () => { status = MeetingStatus.ENDED; },
  };
}

describe('scheduled live agendas', () => {
  beforeEach(() => jest.useFakeTimers());
  afterEach(() => jest.useRealTimers());

  it('commits live topics to the canvas and preserves manual edits and deletions during a late update', async () => {
    const { service, turns, generateAgenda, repo, commitGraph, editCanvas, readCanvas, manualNode, endMeeting } = setupLive();
    service.schedule('session');
    await jest.advanceTimersByTimeAsync(1500);
    const first = (await service.get('session', 'viewer'))!;
    expect(first.canvasVersion).toBe(2);
    expect(commitGraph).toHaveBeenLastCalledWith('canvas', 'host', expect.any(Function), 'meeting:agenda:session');
    const [topic] = first.topics;
    const topicId = `meeting-agenda:session:${topic!.id}`;
    const detailId = `${topicId}:detail:${topic!.details[0]!.id}`;
    expect(readCanvas().nodes).toEqual(expect.arrayContaining([
      manualNode, expect.objectContaining({ id: topicId, text: '배포 일정', speakerTurns: [expect.objectContaining({
        id: 'early', speakerName: '서연',
      })] }),
      expect.objectContaining({ id: detailId, text: '서연은 금요일 제안' }),
    ]));
    const manualEdge: CanvasEdge = { id: 'manual-link', fromNode: 'manual', toNode: topicId, label: '사용자 연결' };
    editCanvas(current => ({
      nodes: current.nodes.filter(node => node.id !== detailId).map(node => node.id === topicId
        ? { ...node, x: 900, y: 123, text: '편집한 배포 제목', label: '편집한 배포 제목' } : node),
      edges: [...current.edges.filter(edge => edge.fromNode !== detailId && edge.toNode !== detailId), manualEdge],
    }));
    endMeeting();
    turns.push({ id: 'late', text: '월요일 오전에 배포 일정을 다시 논의해요.', speakerName: '지민' });
    generateAgenda.mockResolvedValueOnce(JSON.stringify({ topics: [{
      id: topic!.id, label: '배포 일정과 검토 조건', refs: ['late'], details: [
        { id: topic!.details[0]!.id, label: '이전에 삭제한 제안', refs: ['late'], relation: '이견', direction: 'out' },
        { label: '월요일 오전 배포 일정 논의', refs: ['late'], relation: '제안', direction: 'out' },
      ],
    }] }));
    service.schedule('session');
    await jest.advanceTimersByTimeAsync(1500);

    const latest = (await service.get('session', 'viewer'))!;
    expect(latest.canvasVersion).toBe(4);
    expect(readCanvas().nodes.find(node => node.id === topicId)).toMatchObject({
      x: 900, y: 123, text: '편집한 배포 제목', sourceTranscriptIds: ['early', 'late'],
    });
    expect(readCanvas().nodes.some(node => node.id === detailId)).toBe(false);
    expect(readCanvas().edges).toContainEqual(manualEdge);
    expect(readCanvas().nodes).toContainEqual(manualNode);
    expect(readCanvas().nodes).toContainEqual(expect.objectContaining({ text: '월요일 오전 배포 일정 논의' }));
    expect(repo.update).toHaveBeenLastCalledWith('session', expect.objectContaining({
      agendaDiagram: expect.objectContaining({ canvasVersion: 4 }),
      diagramSnapshot: { nodes: readCanvas().nodes, edges: readCanvas().edges },
    }));
    service.onModuleDestroy();
  });

  it('does not advance the transcript checkpoint if the canvas projection rolls back', async () => {
    const { service, repo, beforeGraphCommit, readCanvas, manualNode, generateAgenda } = setupLive();
    beforeGraphCommit.mockRejectedValueOnce(new Error('Canvas transaction rolled back'));
    service.schedule('session');
    await jest.advanceTimersByTimeAsync(1500);
    expect(repo.update).not.toHaveBeenCalled();
    expect(await service.get('session', 'viewer')).toBeNull();
    expect(readCanvas()).toEqual({ version: 1, nodes: [manualNode], edges: [] });

    await service.recover();
    await jest.advanceTimersByTimeAsync(1500);
    expect(generateAgenda).toHaveBeenCalledTimes(2);
    expect((await service.get('session', 'viewer'))?.canvasVersion).toBe(2);
    expect(repo.update).toHaveBeenCalledTimes(1);
    expect(readCanvas().nodes.length).toBeGreaterThan(1);
    service.onModuleDestroy();
  });

  it('coalesces committed turns and updates a known topic and detail by id without dropping other topics', async () => {
    const { service, turns, generateAgenda, repo } = setupLive();
    service.schedule('session');
    service.schedule('session');
    await jest.advanceTimersByTimeAsync(1500);
    const first = await service.get('session', 'viewer');
    const [topic, other] = first!.topics;
    const detail = topic!.details[0]!;
    expect(first?.revision).toBe(1);
    expect(generateAgenda).toHaveBeenCalledTimes(1);

    turns.push({ id: 'follow-up', text: '금요일보다 월요일이 안전합니다.', speakerName: '지민' });
    generateAgenda.mockResolvedValueOnce(JSON.stringify({ topics: [{
      id: topic!.id, label: '배포 일정과 안전성', refs: ['T3'], details: [
        { id: detail.id, label: '금요일 제안에 지민은 월요일 선호', refs: ['T3'], relation: '이견', direction: 'out' },
      ],
    }] }));
    service.schedule('session');
    await jest.advanceTimersByTimeAsync(1500);

    const next = await service.get('session', 'viewer');
    expect(next?.revision).toBe(2);
    expect(next?.topics[0]).toMatchObject({
      id: topic!.id, label: '배포 일정과 안전성', refs: ['early', 'follow-up'],
      details: [{ id: detail.id, refs: ['early', 'follow-up'] }],
    });
    expect(next?.topics[1]).toEqual(other);
    const prompt = generateAgenda.mock.calls[1]?.[1] ?? '';
    expect(prompt).toContain(topic!.id);
    expect(prompt.split('New transcript: ')[1]).toContain('월요일이 안전합니다');
    expect(prompt.split('New transcript: ')[1]).not.toContain('금요일에 배포하면');
    expect(repo.update).toHaveBeenCalledTimes(2);
    service.onModuleDestroy();
  });

  it('keeps a failed window recoverable without a later transcript and checkpoints no-op speech', async () => {
    const { service, generateAgenda, query, repo } = setupLive();
    generateAgenda.mockRejectedValueOnce(new Error('Model unavailable'));
    service.schedule('session');
    await jest.advanceTimersByTimeAsync(1500);
    expect(repo.update).not.toHaveBeenCalled();

    generateAgenda.mockResolvedValueOnce(JSON.stringify({ topics: [] }));
    await service.recover();
    expect(query).toHaveBeenCalledWith(expect.stringContaining('processedTranscriptIds'), [null]);
    expect(query).toHaveBeenCalledWith(expect.stringContaining("c.status <> 'deleted'"), [null]);
    await jest.advanceTimersByTimeAsync(1500);
    expect(repo.update).toHaveBeenCalledWith('session', expect.objectContaining({
      agendaDiagram: expect.objectContaining({ revision: 0, processedTranscriptIds: ['early', 'other'] }),
    }));
    expect(await service.get('session', 'viewer')).toBeNull();
    service.schedule('session');
    await jest.advanceTimersByTimeAsync(1500);
    expect(generateAgenda).toHaveBeenCalledTimes(2);
    service.onModuleDestroy();
  });

  it('releases the live agenda transaction and processes new speech after the current model call', async () => {
    const { service, turns, generateAgenda, repo, transactions } = setupLive();
    let resolveFirst!: (value: string) => void;
    generateAgenda.mockImplementationOnce(() => new Promise(resolve => { resolveFirst = resolve; }));
    generateAgenda.mockResolvedValueOnce(JSON.stringify({ topics: [{
      label: '리뷰 일정', refs: ['T3'], details: [], routing: 'independent',
    }] }));
    service.schedule('session');
    await jest.advanceTimersByTimeAsync(1500);
    expect(generateAgenda).toHaveBeenCalledTimes(1);
    expect(transactions.active()).toBe(0);

    turns.push({ id: 'follow-up', text: '월요일 리뷰 일정을 검토합니다.', speakerName: '지민' });
    service.schedule('session');
    await jest.advanceTimersByTimeAsync(1500);
    expect(generateAgenda).toHaveBeenCalledTimes(1);
    resolveFirst(JSON.stringify({ topics: [{ label: '배포 일정', refs: ['T1'], details: [] }] }));
    await jest.advanceTimersByTimeAsync(0);

    expect(generateAgenda).toHaveBeenCalledTimes(2);
    expect(repo.update).toHaveBeenCalledTimes(2);
    expect((await service.get('session', 'viewer'))?.topics.map(topic => topic.label))
      .toEqual(['배포 일정', '리뷰 일정']);
    service.onModuleDestroy();
  });

  it('shares an in-flight manual update and processes a queued transcript afterwards', async () => {
    const { service, turns, generateAgenda, repo } = setupLive();
    let resolveFirst!: (value: string) => void;
    generateAgenda.mockImplementationOnce(() => new Promise(resolve => { resolveFirst = resolve; }));
    generateAgenda.mockResolvedValueOnce(JSON.stringify({ topics: [{
      label: '리뷰 일정', refs: ['T3'], details: [], routing: 'independent',
    }] }));
    const first = service.generate('session', 'editor');
    const second = service.generate('session', 'editor');
    await jest.advanceTimersByTimeAsync(0);
    expect(generateAgenda).toHaveBeenCalledTimes(1);

    turns.push({ id: 'follow-up', text: '월요일 리뷰 일정을 검토합니다.', speakerName: '지민' });
    service.schedule('session');
    await jest.advanceTimersByTimeAsync(1500);
    expect(generateAgenda).toHaveBeenCalledTimes(1);

    resolveFirst(JSON.stringify({ topics: [{ label: '배포 일정', refs: ['T1'], details: [] }] }));
    expect(await first).toEqual(await second);
    await jest.advanceTimersByTimeAsync(0);
    expect(generateAgenda).toHaveBeenCalledTimes(2);
    expect(repo.update).toHaveBeenCalledTimes(2);
    expect((await service.get('session', 'viewer'))?.topics.map(topic => topic.label))
      .toEqual(['배포 일정', '리뷰 일정']);
    service.onModuleDestroy();
  });

  it.each([
    ['a graph change', [{ label: '이전 결과', refs: ['T1'], details: [] }]],
    ['an empty checkpoint', []],
  ])('rejects %s computed from an older live revision', async (_name, topics) => {
    const { service, replica, turns, generateAgenda, repo, readCanvas } = setupLive();
    let resolveFirst!: (value: string) => void;
    generateAgenda.mockImplementationOnce(() => new Promise(resolve => { resolveFirst = resolve; }));
    const slow = service.generate('session', 'editor');
    await jest.advanceTimersByTimeAsync(0);
    turns.push({ id: 'follow-up', text: '월요일 리뷰 일정을 검토합니다.', speakerName: '지민' });
    generateAgenda.mockResolvedValueOnce(JSON.stringify({ topics: [{ label: '최신 리뷰 일정', refs: ['T3'], details: [] }] }));
    const otherReplica = replica();
    const latest = await otherReplica.generate('session', 'editor');

    resolveFirst(JSON.stringify({ topics }));
    await expect(slow).resolves.toEqual(latest);
    expect(repo.update).toHaveBeenCalledTimes(1);
    expect(readCanvas().version).toBe(2);
    expect(readCanvas().nodes).toContainEqual(expect.objectContaining({ text: '최신 리뷰 일정' }));
    service.onModuleDestroy();
    otherReplica.onModuleDestroy();
  });

  it('retains grounded items when one model topic or optional field violates the schema', async () => {
    const { service, generateAgenda, repo } = setupLive();
    generateAgenda.mockResolvedValueOnce(JSON.stringify({ topics: [
      { id: 'invented', label: '배포 일정', refs: ['T1'], details: [
        { label: '금요일 제안', refs: ['T1'], relation: '제안', direction: 'out' },
        { label: '형식 오류', refs: ['T1'], relation: '우려', direction: 'both' },
      ], check: [], insight: { implication: '불완전한 시사점' } },
      { label: '잘못된 출처', refs: 'T1' },
      { label: '고객 문서 정리', refs: ['T2'], routing: 'independent' },
    ] }));
    service.schedule('session');
    await jest.advanceTimersByTimeAsync(1500);

    const saved = await service.get('session', 'viewer');
    expect(saved?.topics).toMatchObject([
      { label: '배포 일정', refs: ['early'], details: [{ label: '금요일 제안' }] },
      { label: '고객 문서 정리', refs: ['other'], details: [] },
    ]);
    expect(saved?.topics[0]?.id).not.toBe('invented');
    expect(saved?.topics[0]?.check).toBeUndefined();
    expect(saved?.topics[0]?.insight).toBeUndefined();
    expect(repo.update).toHaveBeenCalledTimes(1);
    service.onModuleDestroy();
  });

  it('keeps independently labelled milestones in a declared agenda until an explicit transition', async () => {
    const { service, turns, generateAgenda, repo } = setupLive();
    turns.splice(0, turns.length,
      { id: 'intro', text: '누리호흡 결과부터 볼게요 네 번째 문제입니다.', speakerName: '서연' },
      { id: 'early', text: '누리호 네 번째 발사는 새벽 1시 13분에 성공했습니다.', speakerName: '서연' },
      { id: 'other', text: '주위성과 큐브위성 12기가 분리됐습니다.', speakerName: '지민' },
      { id: 'contact', text: '주위성은 1시 55분쯤 남극 세종기지와 첫 교신에 성공했습니다.', speakerName: '지민' },
    );
    generateAgenda.mockResolvedValueOnce(JSON.stringify({ topics: [
      { label: '발사 성공 확인', refs: ['T2'], details: [
        { label: '새벽 1시 13분에 발사', refs: ['T2'], relation: '시각', direction: 'out' },
      ], routing: 'independent' },
      { label: '위성 분리 성공', refs: ['T3'], details: [
        { label: '큐브위성 12기 분리', refs: ['T3'], relation: '주요 결과', direction: 'out' },
      ], routing: 'independent' },
      { label: '주위성 첫 교신', refs: ['T4'], details: [
        { label: '주위성이 세종기지와 첫 교신', refs: ['T4'], relation: '주요 결과', direction: 'out' },
      ], routing: 'independent' },
    ] }));
    service.schedule('session');
    await jest.advanceTimersByTimeAsync(1500);
    const first = (await service.get('session', 'viewer'))!.topics;
    expect(first.map(topic => topic.label)).toEqual(['발사 성공 확인']);
    expect(first[0]?.details.map(detail => detail.label)).toEqual([
      '새벽 1시 13분에 발사', '큐브위성 12기 분리', '주위성이 세종기지와 첫 교신',
    ]);

    turns.push({ id: 'inspection', text: '목표 궤도에서 원격 상태 점검을 진행합니다.', speakerName: '서연' });
    generateAgenda.mockResolvedValueOnce(JSON.stringify({ topics: [{
      label: '원격 상태 점검', refs: ['inspection'], details: [], routing: 'independent',
    }] }));
    service.schedule('session');
    await jest.advanceTimersByTimeAsync(1500);
    const before = (await service.get('session', 'viewer'))!.topics;
    expect(before).toHaveLength(1);
    expect(before[0]).toMatchObject({ id: first[0]!.id, label: '발사 성공 확인' });
    expect(before[0]?.details.at(-1)?.label).toBe('원격 상태 점검');

    turns.push(
      { id: 'transition', text: '이제 전시 기획으로 넘어갈게요.', speakerName: '서연' },
      { id: 'exhibition', text: '위성 분리 장면에서 잠시 멈추면 이해하기 쉽습니다.', speakerName: '지민' },
    );
    generateAgenda.mockResolvedValueOnce(JSON.stringify({ topics: [
      { id: before[0]!.id, label: '전시 기획 논의', refs: ['transition'], details: [
        { id: before[0]!.details[0]!.id, label: '관객이 헷갈리는 지점', refs: ['transition'], relation: '우려', direction: 'out' },
      ], routing: 'independent' },
      { id: before[0]!.id, label: '위성 분리 장면의 시각적 처리', refs: ['exhibition'], details: [
        { label: '위성 분리 장면에서 잠시 멈추기', refs: ['exhibition'], relation: '제안', direction: 'out' },
      ], routing: 'independent' },
    ] }));
    service.schedule('session');
    await jest.advanceTimersByTimeAsync(1500);
    const after = (await service.get('session', 'viewer'))!.topics;
    expect(after.slice(0, 1)).toEqual(before);
    expect(after.slice(1).map(topic => topic.label)).toEqual(['전시 기획 논의']);
    expect(after[1]?.details.map(detail => detail.label)).toEqual(['관객이 헷갈리는 지점', '위성 분리 장면에서 잠시 멈추기']);
    expect(after[1]?.details[0]?.id).not.toBe(before[0]?.details[0]?.id);
    expect(repo.update).toHaveBeenLastCalledWith('session', expect.objectContaining({
      agendaDiagram: expect.objectContaining({ activeTopicIds: [after[1]!.id] }),
    }));

    turns.push({ id: 'return', text: '아까 발사 안건으로 돌아가 볼게요.', speakerName: '서연' });
    generateAgenda.mockResolvedValueOnce(JSON.stringify({ topics: [{
      id: before[0]!.id, label: '발사 성공 확인', refs: ['return'], details: [],
    }] }));
    service.schedule('session');
    await jest.advanceTimersByTimeAsync(1500);
    const resumed = (await service.get('session', 'viewer'))!.topics;
    expect(resumed).toHaveLength(2);
    expect(resumed[0]).toMatchObject({ id: before[0]!.id, refs: ['early', 'other', 'contact', 'inspection', 'return'] });
    service.onModuleDestroy();
  });

  it('routes a return to the earlier cited subject despite the model selecting the currently active topic', async () => {
    const { service, turns, generateAgenda, repo } = setupLive();
    turns.splice(0, turns.length,
      { id: 'heritage', text: '세계유산 확대 등재 안내문부터 볼게요.', speakerName: '서연' },
      { id: 'recommendation', text: '아직 등재 권고 단계이며 최종 결정은 남았습니다.', speakerName: '지민' },
    );
    generateAgenda.mockResolvedValueOnce(JSON.stringify({ topics: [{
      label: '세계유산 확대 등재', refs: ['T1', 'T2'], details: [],
    }] }));
    service.schedule('session');
    await jest.advanceTimersByTimeAsync(1500);
    const original = (await service.get('session', 'viewer'))!.topics[0]!;

    turns.push(
      { id: 'switch', text: '잠깐, 철새 관찰 코스도 얘기해요.', speakerName: '서연' },
      { id: 'tide', text: '밀물 시간에 맞춰 철새를 관찰해요.', speakerName: '지민' },
      { id: 'lens', text: '전망대에서 망원경도 빌릴 수 있어요.', speakerName: '지민' },
      { id: 'time', text: '오전 관찰 일정이 좋겠어요.', speakerName: '서연' },
      { id: 'walk', text: '관찰로가 걸어가기 편해요.', speakerName: '지민' },
    );
    generateAgenda.mockResolvedValueOnce(JSON.stringify({ topics: [{
      label: '철새 관찰 코스', refs: ['T3', 'T4'], details: [
        { label: '밀물 시간에 맞춰 관찰', refs: ['T4'], relation: '조건', direction: 'out' },
      ],
    }] }));
    service.schedule('session');
    await jest.advanceTimersByTimeAsync(1500);
    const bird = (await service.get('session', 'viewer'))!.topics[1]!;

    turns.push({ id: 'return-note', text: '아까 안내문으로 돌아가서 제목에 등재 권고로 적어요.', speakerName: '서연' });
    generateAgenda.mockResolvedValueOnce(JSON.stringify({ topics: [{
      id: bird.id, label: '철새 관찰 코스', refs: ['return-note'], details: [
        { label: '제목에 등재 권고 단계 명시', refs: ['return-note'], relation: '수정', direction: 'out' },
        { label: '관찰로가 걷기 편함', refs: ['walk'], relation: '조건', direction: 'out' },
      ],
    }] }));
    service.schedule('session');
    await jest.advanceTimersByTimeAsync(1500);

    const resumed = (await service.get('session', 'viewer'))!.topics;
    expect(resumed).toHaveLength(2);
    expect(resumed[0]).toMatchObject({
      id: original.id, label: original.label, refs: ['heritage', 'recommendation', 'return-note'],
      details: [{ label: '제목에 등재 권고 단계 명시' }],
    });
    expect(resumed[1]).toEqual(bird);
    expect(generateAgenda.mock.calls[2]?.[1]).toContain(`Return target: ${original.id}`);
    expect(generateAgenda.mock.calls[2]?.[1]).not.toContain('세계유산 확대 등재 안내문부터 볼게요.');
    expect(repo.update).toHaveBeenLastCalledWith('session', expect.objectContaining({
      agendaDiagram: expect.objectContaining({ activeTopicIds: [original.id] }),
    }));

    turns.push({ id: 'return-again', text: '아까 안내문으로 다시 돌아가 볼게요.', speakerName: '서연' });
    generateAgenda.mockResolvedValueOnce(JSON.stringify({ topics: [] }));
    service.schedule('session');
    await jest.advanceTimersByTimeAsync(1500);
    const noPatch = (await service.get('session', 'viewer'))!.topics;
    expect(noPatch[0]?.refs).toContain('return-again');
    expect(noPatch[0]?.details).toEqual(resumed[0]?.details);
    expect(noPatch[1]).toEqual(bird);
    service.onModuleDestroy();
  });

  it('does not duplicate a related branch misclassified as independent, but supports a genuinely separate subject without a cue', async () => {
    const { service, turns, generateAgenda } = setupLive();
    turns.splice(0, turns.length, { id: 'first', text: '과학 전시 기획을 함께 논의해요.', speakerName: '서연' });
    generateAgenda.mockResolvedValueOnce(JSON.stringify({ topics: [{
      label: '과학 전시 기획', refs: ['T1'], details: [],
    }] }));
    service.schedule('session');
    await jest.advanceTimersByTimeAsync(1500);
    const main = (await service.get('session', 'viewer'))!.topics[0]!;

    turns.push(
      { id: 'mock-up', text: '전시의 첫 시안은 카드 3장으로 만들지요.', speakerName: '지민' },
      { id: 'vendor', text: '서버 계약은 유효 기간과 비용을 확인해야 해요.', speakerName: '서연' },
    );
    generateAgenda.mockResolvedValueOnce(JSON.stringify({ topics: [
      { label: '과학 전시 시안', refs: ['T1', 'T2'], routing: 'independent', details: [
        { label: '첫 시안은 카드 3장으로 구성', refs: ['T2'], relation: '제안', direction: 'out' },
      ] },
      { label: '서버 계약 검토', refs: ['T3'], routing: 'independent', details: [] },
    ] }));
    service.schedule('session');
    await jest.advanceTimersByTimeAsync(1500);

    const agenda = (await service.get('session', 'viewer'))!.topics;
    expect(agenda.map(topic => topic.label)).toEqual(['과학 전시 기획', '서버 계약 검토']);
    expect(agenda[0]).toMatchObject({ id: main.id, details: [{ label: '첫 시안은 카드 3장으로 구성' }] });
    expect(agenda[1]?.refs).toEqual(['vendor']);
    service.onModuleDestroy();
  });

  it('uses overlapping opening utterances to group related independent proposals without merging another subject', async () => {
    const { service, turns, generateAgenda } = setupLive();
    turns.splice(0, turns.length,
      { id: 'schedule', text: '워크숍 참가 신청은 이번 주까지 받습니다.', speakerName: '서연' },
      { id: 'capacity', text: '워크숍 참가 신청은 정원 8명으로 제한합니다.', speakerName: '지민' },
      { id: 'storage', text: '창고 출입은 관리팀이 보관하는 카드가 필요합니다.', speakerName: '지민' },
    );
    generateAgenda.mockResolvedValueOnce(JSON.stringify({ topics: [
      { label: '워크숍 일정', refs: ['T1'], details: [], routing: 'independent' },
      { label: '워크숍 정원', refs: ['T2'], details: [
        { label: '정원 8명으로 제한', refs: ['T2'], relation: '조건', direction: 'out' },
      ], routing: 'independent' },
      { label: '창고 출입 카드', refs: ['T3'], details: [], routing: 'independent' },
    ] }));
    service.schedule('session');
    await jest.advanceTimersByTimeAsync(1500);

    const agenda = (await service.get('session', 'viewer'))!.topics;
    expect(agenda.map(topic => topic.label)).toEqual(['워크숍 일정', '창고 출입 카드']);
    expect(agenda[0]).toMatchObject({ refs: ['schedule', 'capacity'], details: [{ label: '정원 8명으로 제한' }] });
    expect(agenda[1]?.refs).toEqual(['storage']);
    service.onModuleDestroy();
  });

  it.each([
    '이제 과학 전시 기획으로 넘어갈게요.',
    '잠깐, 철새 관찰 코스도 얘기해요.',
  ])('finishes the previous excerpt before the next explicit agenda %s', async (transition) => {
    const { service, turns, generateAgenda } = setupLive();
    turns.push({ id: 'switch', text: transition, speakerName: '지민' });
    generateAgenda.mockResolvedValueOnce(JSON.stringify({ topics: [] }));
    generateAgenda.mockResolvedValueOnce(JSON.stringify({ topics: [] }));
    service.schedule('session');
    await jest.advanceTimersByTimeAsync(3000);

    expect(generateAgenda).toHaveBeenCalledTimes(2);
    expect(generateAgenda.mock.calls[0]?.[1].split('New transcript: ')[1]).not.toContain(transition);
    expect(generateAgenda.mock.calls[1]?.[1]).toContain('Agenda transition: new');
    expect(generateAgenda.mock.calls[1]?.[1].split('New transcript: ')[1]).toContain(transition);
    service.onModuleDestroy();
  });

  it('checkpoints exact courtesies without sending or citing them and keeps substantive text that starts with thanks', async () => {
    const { service, turns, generateAgenda, repo } = setupLive();
    turns.splice(0, turns.length, { id: 'thanks', text: '감사합니다.', speakerName: '서연' });
    service.schedule('session');
    await jest.advanceTimersByTimeAsync(1500);
    expect(generateAgenda).not.toHaveBeenCalled();
    expect(repo.update).toHaveBeenLastCalledWith('session', expect.objectContaining({
      agendaDiagram: expect.objectContaining({ processedTranscriptIds: ['thanks'], revision: 0 }),
    }));

    turns.push(
      { id: 'courtesy', text: '고맙습니다!', speakerName: '지민' },
      { id: 'proposal', text: '감사합니다. 월요일에 배포합시다.', speakerName: '서연' },
    );
    generateAgenda.mockResolvedValueOnce(JSON.stringify({ topics: [{
      label: '배포 일정', refs: ['T1', 'thanks', 'courtesy'], details: [],
    }] }));
    service.schedule('session');
    await jest.advanceTimersByTimeAsync(1500);

    const prompt = generateAgenda.mock.calls[0]?.[1];
    expect(prompt).toContain('Earlier transcript: []');
    expect(prompt).toContain('감사합니다. 월요일에 배포합시다.');
    expect(prompt).not.toContain('고맙습니다!');
    expect((await service.get('session', 'viewer'))?.topics[0]?.refs).toEqual(['proposal']);
    expect(repo.update).toHaveBeenLastCalledWith('session', expect.objectContaining({
      agendaDiagram: expect.objectContaining({ processedTranscriptIds: ['thanks', 'courtesy', 'proposal'] }),
    }));
    expect(turns[0]).toMatchObject({ id: 'thanks', text: '감사합니다.' });
    service.onModuleDestroy();
  });
});
