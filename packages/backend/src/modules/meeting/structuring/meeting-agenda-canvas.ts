import { isDeepStrictEqual } from 'node:util';
import type { CanvasEdge, CanvasMeetingAgenda, CanvasNode, MeetingTurn } from '../../../entities/canvas.entity';
import type { MeetingAgenda } from '../../../entities/meeting-session.entity';
import { facingSides } from '../../ai/layout/layout.interface';

interface AgendaProjection {
  sessionId: string;
  previousAgenda: MeetingAgenda | null | undefined;
  agenda: MeetingAgenda;
  nodes: readonly CanvasNode[];
  edges: readonly CanvasEdge[];
  transcript: readonly MeetingTurn[];
}

type Bounds = Pick<CanvasNode, 'x' | 'y' | 'width' | 'height'>;
type Card = Bounds & {
  id: string;
  label: string;
  refs: string[];
  appearance: CanvasMeetingAgenda;
};

const columnWidth = 548;
const columnGap = 64;
const outsideGap = 96;
const cardGap = 18;
const topicLeft = 174;
const topicTop = 10;
// The insight card can expand independently in the editor.
const insightSpace = 270;

function agendaLayout(prefix: string, agenda: MeetingAgenda | null | undefined) {
  let offsetY = 0;
  let rowHeight = 0;
  return (agenda?.topics ?? []).map((topic, index) => {
    const column = index % 2;
    const x = column * (columnWidth + columnGap);
    const tone = column === 0 ? 'cyan' : 'violet';
    const id = prefix + (topic.id ? encodeURIComponent(topic.id) : `legacy-topic-${index}`);
    const makeCard = (cardId: string, kind: CanvasMeetingAgenda['kind'], label: string, refs: string[],
      bounds: Bounds, note?: CanvasMeetingAgenda['note']): Card => ({
      id: cardId, label, refs, ...bounds, x: x + bounds.x, y: offsetY + bounds.y,
      appearance: { kind, tone, ...(note ? { note } : {}) },
    });
    const root = makeCard(id, 'topic', topic.label, topic.refs, { x: topicLeft, y: topicTop, width: 200, height: 84 });
    const cards = [root];
    let incoming = 0;
    let outgoing = 0;
    const links = topic.details.map((detail, detailIndex) => {
      const detailKey = detail.id ? encodeURIComponent(detail.id) : `legacy-detail-${detailIndex}`;
      const detailId = `${id}:detail:${detailKey}`;
      const isIncoming = detail.direction === 'in';
      const position = isIncoming ? incoming++ : outgoing++;
      cards.push(makeCard(detailId, 'detail', detail.label, detail.refs, {
        x: isIncoming ? 0 : 392, y: position * 106, width: 156, height: 68,
      }));
      return {
        id: `${detailId}:relation`, label: detail.relation,
        fromNode: isIncoming ? detailId : id, toNode: isIncoming ? id : detailId,
      };
    });
    let nextY = Math.max(130, Math.max(incoming, outgoing) * 106);
    if (topic.check) {
      cards.push(makeCard(`${id}:check`, 'check', topic.check.label, topic.check.refs, {
        x: 0, y: nextY, width: columnWidth, height: 38,
      }));
      nextY += 56;
    }
    if (topic.insight) {
      cards.push(makeCard(`${id}:insight`, 'insight', topic.label, topic.insight.refs, {
        x: 0, y: nextY, width: columnWidth, height: 44,
      }, topic.insight));
      nextY += insightSpace;
    }
    rowHeight = Math.max(rowHeight, nextY);
    if (column === 1) {
      offsetY += rowHeight + columnGap;
      rowHeight = 0;
    }
    return { root, cards, links, tone };
  });
}

function occupiedHeight(node: CanvasNode) {
  return node.meetingAgenda?.kind === 'insight' ? Math.max(node.height, insightSpace) : node.height;
}

function nextOpenY(bounds: Bounds, height: number, nodes: Iterable<CanvasNode>) {
  const sameColumn = [...nodes].filter(node =>
    node.x < bounds.x + bounds.width + cardGap && bounds.x < node.x + node.width + cardGap,
  ).sort((first, second) => first.y - second.y);
  let y = bounds.y;
  for (const node of sameColumn) {
    const bottom = node.y + occupiedHeight(node) + cardGap;
    if (node.y < y + height + cardGap && y < bottom) y = bottom;
  }
  return y;
}

function nodeSource(card: Card, transcript: Map<string, MeetingTurn>, existing?: CanvasNode) {
  const previous = new Map(existing?.speakerTurns?.map(turn => [turn.id, turn]));
  const sourceTranscriptIds = [...new Set(card.refs)];
  const speakerTurns = sourceTranscriptIds.flatMap(id => {
    const turn = transcript.get(id) ?? previous.get(id);
    return turn ? [turn] : [];
  }).sort((a, b) => a.startMs - b.startMs);
  return { sourceTranscriptIds, speakerTurns };
}

/** Merge a new agenda into the same canvas. The last committed agenda is the AI baseline. */
export function projectMeetingAgendaToCanvas({ sessionId, previousAgenda, agenda, nodes, edges, transcript }: AgendaProjection): {
  nodes: CanvasNode[]; edges: CanvasEdge[]; changed: boolean;
} {
  const prefix = `meeting-agenda:${sessionId}:`;
  const previous = agendaLayout(prefix, previousAgenda);
  const priorCards = new Map(previous.flatMap(group => group.cards.map(card => [card.id, card] as const)));
  const priorLinks = new Map(previous.flatMap(group => group.links.map(link => [link.id, link] as const)));
  const canvasNodes = new Map(nodes.map(node => [node.id, node]));
  const canvasEdges = new Map(edges.map(edge => [edge.id, edge]));
  const source = new Map(transcript.map(turn => [turn.id, turn]));
  const firstExisting = previous.find(({ root }) => canvasNodes.get(root.id)?.meetingAgenda?.kind === 'topic')?.root;
  const anchor = firstExisting ? canvasNodes.get(firstExisting.id) : undefined;
  const originX = anchor && firstExisting ? anchor.x - firstExisting.x
    : nodes.length ? nodes.reduce((right, node) => Math.max(right, node.x + node.width), -Infinity) + outsideGap : 0;
  const originY = anchor && firstExisting ? anchor.y - firstExisting.y
    : nodes.length ? nodes.reduce((top, node) => Math.min(top, node.y), Infinity) : 0;
  let changed = false;

  for (const { root, cards, links, tone } of agendaLayout(prefix, agenda)) {
    const existingRoot = canvasNodes.get(root.id);
    // A missing node that appeared in the previous projection was deleted in the editor.
    if (priorCards.has(root.id) && !existingRoot) continue;
    if (canvasEdges.has(root.id) || (existingRoot && existingRoot.meetingAgenda?.kind !== 'topic')) continue;

    for (const card of cards) {
      const existing = canvasNodes.get(card.id);
      const prior = priorCards.get(card.id);
      if (existing) {
        if (!prior || existing.meetingAgenda?.kind !== card.appearance.kind) continue;
        const priorText = (existing.text ?? existing.label) === prior.label &&
          (existing.label === undefined || existing.label === prior.label);
        const next: CanvasNode = {
          ...existing,
          ...(priorText && card.label !== prior.label ? { label: card.label, text: card.label } : {}),
          meetingAgenda: isDeepStrictEqual(existing.meetingAgenda, prior.appearance)
            ? card.appearance : existing.meetingAgenda,
          ...nodeSource(card, source, existing),
        };
        if (!isDeepStrictEqual(existing, next)) {
          canvasNodes.set(card.id, next);
          changed = true;
        }
      } else if (!prior && !canvasEdges.has(card.id)) {
        const rootPosition = canvasNodes.get(root.id);
        const position = rootPosition
          ? { x: rootPosition.x - root.x, y: rootPosition.y - root.y }
          : { x: originX, y: originY };
        const { width, height } = card;
        const bounds = { x: card.x + position.x, y: card.y + position.y, width, height };
        const y = nextOpenY(bounds, card.appearance.kind === 'insight' ? insightSpace : height, canvasNodes.values());
        canvasNodes.set(card.id, {
          id: card.id, type: 'text', ...bounds, y, label: card.label, text: card.label,
          meetingAgenda: card.appearance, ...nodeSource(card, source),
        });
        changed = true;
      }
    }

    for (const link of links) {
      const from = canvasNodes.get(link.fromNode);
      const to = canvasNodes.get(link.toNode);
      if (!from?.meetingAgenda || !to?.meetingAgenda) continue;
      const current = canvasEdges.get(link.id);
      const prior = priorLinks.get(link.id);
      if (!current && !prior && !canvasNodes.has(link.id)) {
        canvasEdges.set(link.id, {
          ...link, ...facingSides(from, to), toEnd: 'arrow', edgeType: 'step',
          diagramMode: 'meeting-agenda', direction: 'forward', lineWidth: 'thin',
          color: tone === 'cyan' ? '#6ca6b7' : '#9a8ab6',
        });
        changed = true;
      } else if (current && prior && current.diagramMode === 'meeting-agenda') {
        const generatedEndpoints = current.fromNode === prior.fromNode && current.toNode === prior.toNode;
        const reversed = link.fromNode !== prior.fromNode || link.toNode !== prior.toNode;
        const next: CanvasEdge = {
          ...current,
          ...(current.label === prior.label ? { label: link.label } : {}),
          ...(generatedEndpoints && reversed ? { fromNode: link.fromNode, toNode: link.toNode, ...facingSides(from, to) } : {}),
        };
        if (!isDeepStrictEqual(current, next)) {
          canvasEdges.set(link.id, next);
          changed = true;
        }
      }
    }
  }

  return { nodes: [...canvasNodes.values()], edges: [...canvasEdges.values()], changed };
}
