import type { MeetingAgendaDiagram, MeetingAgendaTopic, MeetingTranscriptItem } from '@/lib/api/meeting';
import type { CanvasEdge, CanvasNode, CanvasNodeData, NodeSide } from '@/types';

type AgendaNode = NonNullable<CanvasNodeData['meetingAgenda']>;
type Point = { x: number; y: number };
type VerticalBounds = { top: number; bottom: number };

const mobileWidth = 340;
const desktopColumnWidth = 548;
const desktopColumnGap = 64;

export function meetingAgendaViewportWidth(compact: boolean) {
  return compact ? mobileWidth : desktopColumnWidth * 2 + desktopColumnGap;
}

/** Keep mobile agenda cards between the fixed toolbar and the transcript sheet. */
export function meetingAgendaMobilePadding(
  canvas: VerticalBounds,
  toolbar?: VerticalBounds,
  sheet?: VerticalBounds,
): { top: `${number}px`; bottom: `${number}px`; left: '12px'; right: '12px' } {
  const gap = 12;
  const minimumContentHeight = 48;
  const maxInsets = Math.max(0, Math.floor(canvas.bottom - canvas.top) - minimumContentHeight);
  const toolbarInset = toolbar ? Math.ceil(toolbar.bottom - canvas.top) : 0;
  const sheetInset = sheet ? Math.ceil(canvas.bottom - sheet.top) : 0;
  const top = Math.min(maxInsets, Math.max(0, toolbarInset) + gap);
  const bottom = Math.min(maxInsets - top, Math.max(0, sheetInset) + gap);
  return { top: `${top}px`, bottom: `${bottom}px`, left: '12px', right: '12px' };
}

export function layoutMeetingAgenda(diagram: MeetingAgendaDiagram, transcript: MeetingTranscriptItem[], compact: boolean) {
  const nodes: CanvasNode[] = [];
  const edges: CanvasEdge[] = [];
  const transcriptById = new Map(transcript.map(turn => [turn.id, turn]));
  const columns = compact ? 1 : 2;
  const width = compact ? mobileWidth : desktopColumnWidth;
  let offsetY = 0;
  let rowBottom = 0;

  diagram.topics.forEach((topic, index) => {
    const offsetX = index % columns * (width + desktopColumnGap);
    const tone = index % 2 === 0 ? 'cyan' : 'violet';
    const id = topic.id ?? `agenda-${index}`;
    const incoming = topic.details.filter(detail => detail.direction === 'in');
    const outgoing = topic.details.filter(detail => detail.direction === 'out');
    const vertical = incoming.length > 0 && incoming.length <= 2 && outgoing.length <= 2;
    const columnsCount = Math.max(incoming.length, outgoing.length, 1);
    const columnHeight = 82 + (columnsCount - 1) * 131;
    const lateral = incoming.length > 0 && !vertical;
    const rootWidth = lateral ? (compact ? 116 : 160) : compact ? 148 : vertical ? 232 : 222;
    const boxWidth = lateral ? (compact ? 94 : 155) : compact ? 135 : vertical ? 222 : 196;
    const root: Point = vertical
      ? { x: (width - rootWidth) / 2, y: 139 }
      : { x: incoming.length ? (width - rootWidth) / 2 : 0, y: Math.max(0, (columnsCount - 1) * 65.5 + 9) };

    const addNode = (key: string, kind: AgendaNode['kind'], value: { label: string; refs: string[] },
      point: Point, nodeWidth: number, minHeight: number, note?: AgendaNode['note']) => {
      const position = { x: offsetX + point.x, y: offsetY + point.y };
      const turns = value.refs.flatMap(ref => {
        const turn = transcriptById.get(ref);
        return turn ? [{ id: turn.id, startMs: turn.startMs, text: turn.text, speakerId: turn.speakerId, speakerName: turn.speakerName }] : [];
      }).sort((a, b) => a.startMs - b.startMs);
      nodes.push({
        id: key, type: 'text', position,
        draggable: false, connectable: false, selectable: false, deletable: false,
        style: { width: nodeWidth, minHeight },
        data: { type: 'text', text: value.label, label: value.label, speakerTurns: turns,
          meetingAgenda: note ? { kind, tone, note } : { kind, tone } },
      });
    };

    addNode(id, 'topic', topic, root, rootWidth, 84);
    const addDetails = (items: MeetingAgendaTopic['details'], isInput: boolean) => {
      items.forEach((detail, detailIndex) => {
        const key = detail.id ? `${id}-${detail.id}` : `${id}-${detail.direction}-${detailIndex}`;
        const point = vertical
          ? { x: items.length === 1 ? (width - boxWidth) / 2 : detailIndex * (width - boxWidth),
              y: isInput ? 0 : 295 }
          : { x: isInput ? 0 : width - boxWidth, y: detailIndex * 131 + 20 };
        const side: NodeSide = vertical ? 'bottom' : 'right';
        const opposite: NodeSide = vertical ? 'top' : 'left';
        addNode(key, 'detail', detail, point, boxWidth, 62);
        edges.push({
          id: `${key}-relation`, type: 'default', selectable: false, deletable: false,
          source: isInput ? key : id, target: isInput ? id : key, sourceHandle: side, targetHandle: opposite,
          data: { label: detail.relation, diagramMode: 'meeting-agenda', edgeType: 'step', lineWidth: 'thin',
            direction: 'forward', color: tone === 'cyan' ? '#6ca6b7' : '#9a8ab6' },
        });
      });
    };
    addDetails(incoming, true);
    addDetails(outgoing, false);

    let nextY = vertical ? 365 : Math.max(365, columnHeight + 14);
    if (topic.check) {
      addNode(`${id}-check`, 'check', topic.check, { x: 0, y: nextY }, width, 35);
      nextY += 42;
    }
    if (topic.insight) {
      addNode(`${id}-insight`, 'insight', { label: topic.label, refs: topic.insight.refs },
        { x: 0, y: nextY }, width, 40, topic.insight);
      // Keep each topic in place when a card expands.
      nextY += compact ? 390 : 290;
    }
    rowBottom = Math.max(rowBottom, nextY);
    if (index % columns === columns - 1) {
      offsetY += rowBottom + 68;
      rowBottom = 0;
    }
  });

  return { nodes, edges };
}

type AgendaGraph = ReturnType<typeof layoutMeetingAgenda>;

/** Keep the positions of visible nodes. Place only the additions into available space. */
export function retainMeetingAgendaPositions(graph: AgendaGraph, previous: AgendaGraph | undefined): AgendaGraph {
  if (!previous?.nodes.length) return graph;
  const old = new Map(previous.nodes.map(node => [node.id, node]));
  const width = (node: CanvasNode) => Number(node.style?.width ?? 0);
  const height = (node: CanvasNode) => node.data.meetingAgenda?.kind === 'insight'
    ? 268 : Number(node.style?.minHeight ?? 0);
  const nodes = graph.nodes.map(node => {
    const last = old.get(node.id);
    return last ? { ...node, position: last.position, style: { ...node.style, width: width(last) } } : { ...node };
  });
  const placed = nodes.filter(node => old.has(node.id));
  for (const node of nodes) {
    if (old.has(node.id)) continue;
    const { x, y } = node.position;
    let safeY = y;
    // Search down the column rather than shifting an existing topic or its open insight.
    for (const item of [...placed].sort((a, b) => a.position.y - b.position.y)) {
      if (item.position.x >= x + width(node) + 12 || item.position.x + width(item) + 12 <= x) continue;
      if (item.position.y < safeY + height(node) + 12 && item.position.y + height(item) + 12 > safeY) {
        safeY = item.position.y + height(item) + 18;
      }
    }
    if (safeY !== y) node.position = { x, y: safeY };
    placed.push(node);
  }
  const final = new Map(nodes.map(node => [node.id, node]));
  const projected = new Map(graph.nodes.map(node => [node.id, node]));
  const edges = graph.edges.map(edge => {
    const start = final.get(edge.source);
    const end = final.get(edge.target);
    if (!start || !end) return edge;
    // Preserve routing for the normal layout. Recalculate only if a retained/additional node moved.
    const unchanged = [start, end].every(node => {
      const proposal = projected.get(node.id);
      return proposal && node.position.x === proposal.position.x && node.position.y === proposal.position.y
        && width(node) === width(proposal);
    });
    if (unchanged) return edge;
    const dx = end.position.x + (width(end) - width(start)) / 2 - start.position.x;
    const dy = end.position.y + (height(end) - height(start)) / 2 - start.position.y;
    const horizontal = Math.abs(dx) > Math.abs(dy);
    const [sourceHandle, targetHandle] = horizontal ? (dx >= 0 ? ['right', 'left'] : ['left', 'right'])
      : dy >= 0 ? ['bottom', 'top'] : ['top', 'bottom'];
    return { ...edge, sourceHandle, targetHandle };
  });
  return { nodes, edges };
}
