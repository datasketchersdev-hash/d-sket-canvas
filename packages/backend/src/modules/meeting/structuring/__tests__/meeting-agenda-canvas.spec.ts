import type { CanvasNode, MeetingTurn } from '../../../../entities/canvas.entity';
import type { MeetingAgenda } from '../../../../entities/meeting-session.entity';
import { NodeSchema } from '../../../canvas/dto/node.dto';
import { projectMeetingAgendaToCanvas } from '../meeting-agenda-canvas';

const sessionId = 'session-1';
const prefix = `meeting-agenda:${sessionId}:`;
const rootId = `${prefix}launch`;
const prepId = `${rootId}:detail:prep`;
const contactId = `${rootId}:detail:contact`;
const noteId = `${rootId}:insight`;
const prepLink = `${prepId}:relation`;
const first: MeetingTurn = {
  id: '665ec048-5f33-4cea-9441-bcf25f55ea93', startMs: 1000, speakerId: 'speaker-1', speakerName: '민수',
  text: '새벽에 발사 준비를 마쳤습니다.',
};
const second: MeetingTurn = {
  id: '2b3882c7-105d-45d6-8ea6-fb729c8a8730', startMs: 9000, speakerId: 'speaker-2', speakerName: '서연',
  text: '주 위성과 첫 교신에도 성공했습니다.',
};

const topic: MeetingAgenda['topics'][number] = {
  id: 'launch', label: '위성 발사 결과', refs: [second.id, first.id, second.id],
  details: [
    { id: 'prep', label: '발사 전 점검 완료', direction: 'in', relation: '배경', refs: [first.id] },
    { id: 'contact', label: '주 위성 첫 교신 성공', direction: 'out', relation: '결과', refs: [second.id] },
  ],
  check: { label: '교신 시각 확인', refs: [second.id] },
  insight: { implication: '교신 기록을 보존한다.', rationale: '첫 교신이 확인됐다.', question: '교신 시각을 확인했나?', refs: [second.id] },
};
const manual: CanvasNode = { id: 'manual', type: 'text', text: '직접 쓴 메모', x: 0, y: 12, width: 330, height: 100 };

function agenda(topics = [topic]): MeetingAgenda {
  return { transcriptHash: 'transcript', generatedAt: '2026-12-03T04:25:00.000Z', topics };
}

function initialProjection() {
  return projectMeetingAgendaToCanvas({
    sessionId, previousAgenda: null, agenda: agenda(), nodes: [manual], edges: [], transcript: [second, first],
  });
}

describe('projectMeetingAgendaToCanvas', () => {
  it('appends saved text cards and directed edges away from manually placed nodes', () => {
    const projection = initialProjection();
    expect(projection.changed).toBe(true);
    expect(projection.nodes[0]).toBe(manual);
    expect(projection.nodes.map(node => node.id)).toEqual([manual.id, rootId, prepId, contactId, `${rootId}:check`, noteId]);
    expect(projection.nodes.slice(1).every(node => node.x > manual.x + manual.width)).toBe(true);
    expect(projection.nodes.find(node => node.id === rootId)).toMatchObject({
      text: topic.label, sourceTranscriptIds: [second.id, first.id], speakerTurns: [first, second],
      meetingAgenda: { kind: 'topic', tone: 'cyan' },
    });
    expect(projection.edges).toEqual([
      expect.objectContaining({ id: prepLink, fromNode: prepId, toNode: rootId, label: '배경', diagramMode: 'meeting-agenda' }),
      expect.objectContaining({ id: `${contactId}:relation`, fromNode: rootId, toNode: contactId, label: '결과' }),
    ]);
    const note = projection.nodes.find(node => node.id === noteId);
    expect(NodeSchema.parse(note).meetingAgenda).toEqual({ kind: 'insight', tone: 'cyan', note: topic.insight });
  });

  it('keeps a replay idempotent and retains citations without duplicate transcript rows', () => {
    const published = initialProjection();
    const result = projectMeetingAgendaToCanvas({
      sessionId, previousAgenda: agenda(), agenda: agenda(), nodes: published.nodes, edges: published.edges, transcript: [second],
    });
    expect(result.changed).toBe(false);
    expect(result.nodes).toEqual(published.nodes);
    expect(result.edges).toEqual(published.edges);
  });

  it('applies AI corrections and new details while preserving manual text, position, and edge edits', () => {
    const published = initialProjection();
    const laterDetail = { id: 'check', label: '추가 교신 예정', direction: 'out' as const, relation: '후속', refs: [second.id] };
    const revised = {
      ...topic, label: '누리호 4차 발사 결과',
      details: [{ ...topic.details[0]!, label: '발사 전 센서 점검', relation: '점검' },
        { ...topic.details[1]!, direction: 'in' as const }, laterDetail],
    };
    const edited = published.nodes.map(node => node.id === rootId ? {
      ...node, text: '수정한 회의 제목', x: node.x + 92, y: node.y + 35,
    } : node);
    const editedEdges = published.edges.map(edge => edge.id === prepLink ? { ...edge, label: '직접 쓴 설명' } : edge);
    const result = projectMeetingAgendaToCanvas({
      sessionId, previousAgenda: agenda(), agenda: agenda([revised]), nodes: edited, edges: editedEdges, transcript: [first, second],
    });
    expect(result.changed).toBe(true);
    expect(result.nodes.find(node => node.id === rootId)).toEqual(edited.find(node => node.id === rootId));
    expect(result.nodes.find(node => node.id === prepId)?.text).toBe('발사 전 센서 점검');
    expect(result.nodes.find(node => node.id === `${rootId}:detail:check`)?.text).toBe('추가 교신 예정');
    expect(result.edges.find(edge => edge.id === prepLink)?.label).toBe('직접 쓴 설명');
    expect(result.edges.find(edge => edge.id === `${contactId}:relation`)).toMatchObject({ fromNode: contactId, toNode: rootId });
    expect(result.edges).toHaveLength(3);
  });

  it('does not resurrect a deleted node or relation on a later update', () => {
    const published = initialProjection();
    const result = projectMeetingAgendaToCanvas({
      sessionId, previousAgenda: agenda(),
      agenda: agenda([{ ...topic, label: '목표 궤도 진입과 첫 교신' }]),
      nodes: published.nodes.filter(node => node.id !== prepId), edges: [], transcript: [first, second],
    });
    expect(result.nodes.find(node => node.id === rootId)?.text).toBe('목표 궤도 진입과 첫 교신');
    expect(result.nodes.some(node => node.id === prepId)).toBe(false);
    expect(result.edges).toEqual([]);
  });

  it('preserves a deleted topic and leaves an independent topic available for a later meeting', () => {
    const published = initialProjection();
    const changedTopic = { ...topic, details: [...topic.details,
      { id: 'later', label: '다음 발표', direction: 'out' as const, relation: '후속', refs: [second.id] }] };
    const result = projectMeetingAgendaToCanvas({
      sessionId, previousAgenda: agenda(), agenda: agenda([changedTopic]),
      nodes: published.nodes.filter(node => node.id !== rootId), edges: [], transcript: [first, second],
    });
    expect(result.changed).toBe(false);
    expect(result.nodes.some(node => node.id === rootId || node.id === `${rootId}:detail:later`)).toBe(false);

    const later = projectMeetingAgendaToCanvas({
      sessionId: 'session-2', previousAgenda: null, agenda: agenda(),
      nodes: result.nodes, edges: result.edges, transcript: [first, second],
    });
    expect(later.nodes.some(node => node.id === 'meeting-agenda:session-2:launch')).toBe(true);
    expect(later.nodes.slice(0, result.nodes.length)).toEqual(result.nodes);
  });
});
