import { isDeepStrictEqual } from 'node:util';
import { isRecord } from '../../../common/guards/type-guards';
import type { CanvasEdge, CanvasNode, MeetingTurn } from '../../../entities/canvas.entity';
import { VALID_NODE_TYPES } from '../../canvas/canvas-node.validator';
import { EdgeSchema } from '../../canvas/dto/edge.dto';
import { estimateNodeSize } from './structuring-layout.service';
import { sourceExcerpt } from './meeting-turns';
import { facingSides } from '../../ai/layout/layout.interface';
import { VALID_STRATEGIES, type StructuringResult } from './structuring-strategy.interface';

interface CanvasGraph {
  nodes: readonly CanvasNode[];
  edges: readonly CanvasEdge[];
}

interface MeetingGraphChange {
  current: CanvasGraph;
  baseline: CanvasGraph;
  result: StructuringResult;
  ownedNodeIds: ReadonlySet<string>;
  ownedEdgeIds: ReadonlySet<string>;
  additionPrefix?: string;
  turns?: readonly MeetingTurn[];
  chronological?: boolean;
}

const NODE_TYPES: ReadonlySet<string> = new Set(VALID_NODE_TYPES);
const MINDMAP_LEVELS = new Set(['root', 'branch', 'leaf']);
const DIAGRAM_MODES: ReadonlySet<string> = new Set(VALID_STRATEGIES);
const EDGE_DISPLAY = EdgeSchema.omit({ id: true, fromNode: true, toNode: true });
const NODE_GAP = 40;
const NODE_TYPE_BY_ROLE: Partial<Record<string, CanvasNode['type']>> = {
  decision: 'flowchart-decision',
  'flowchart-start': 'flowchart-start',
  'flowchart-end': 'flowchart-end',
  'flowchart-decision': 'flowchart-decision',
  'flowchart-process': 'flowchart-process',
  'mindmap-root': 'mindmap-root',
  'mindmap-branch': 'mindmap-branch',
  'mindmap-leaf': 'mindmap-leaf',
  'meeting-root': 'text',
  agenda: 'text',
  issue: 'text',
  option: 'text',
  evidence: 'text',
  action: 'text',
  risk: 'text',
  'parking-lot': 'text',
};
const DIAGRAM_ROLES = new Set(Object.keys(NODE_TYPE_BY_ROLE));

function text(value: unknown): string | undefined {
  return typeof value === 'string' ? value : undefined;
}

function finite(value: unknown): number | undefined {
  return typeof value === 'number' && Number.isFinite(value) ? value : undefined;
}

function payload(value: unknown): Record<string, unknown> {
  if (!isRecord(value)) return {};
  return isRecord(value.data) ? { ...value.data, ...value } : value;
}

function nodeDisplay(raw: Record<string, unknown>, turns?: readonly MeetingTurn[], previous?: CanvasNode): Record<string, unknown> {
  const display: Record<string, unknown> = {};
  for (const key of ['text', 'label', 'color', 'sourceQuote', 'status'] as const) {
    const value = text(raw[key]);
    if (value !== undefined) display[key] = value;
  }
  for (const key of ['role', 'diagramRole'] as const) {
    const value = text(raw[key]);
    if (value && DIAGRAM_ROLES.has(value)) display[key] = value;
  }
  const level = text(raw.mindmapLevel);
  if (level && MINDMAP_LEVELS.has(level)) display.mindmapLevel = level;

  if (display.diagramRole === undefined && display.role !== undefined) display.diagramRole = display.role;
  const depth = finite(raw.depth);
  if (depth !== undefined && Number.isInteger(depth) && depth >= 0) display.depth = depth;
  if (Array.isArray(raw.sourceTranscriptIds)) {
    const cited = new Set(raw.sourceTranscriptIds.filter(id => typeof id === 'string'));
    if (turns) {
      const byId = new Map(previous?.speakerTurns?.map(turn => [turn.id, turn]));
      for (const turn of turns) {
        if (!cited.has(turn.id)) continue;
        const context = `${display.label ?? previous?.label ?? ''} ${display.text ?? previous?.text ?? ''}`;
        const suggested = isRecord(raw.excerpts) ? raw.excerpts[turn.id] : undefined;
        const excerpt = sourceExcerpt(turn, context, suggested) ?? byId.get(turn.id)?.excerpt;
        byId.set(turn.id, excerpt ? { ...turn, excerpt } : turn);
      }
      if (byId.size) {
        const ordered = [...byId.values()].sort((a, b) => a.startMs - b.startMs);
        display.speakerTurns = ordered;
        display.sourceTranscriptIds = [...new Set([...(previous?.sourceTranscriptIds ?? []), ...ordered.map(turn => turn.id)])];
      }
    } else display.sourceTranscriptIds = [...cited];
  }
  // Text nodes are rendered from text, while meeting prompts sometimes send only label.
  if (display.label !== undefined && display.text === undefined) display.text = display.label;
  return display;
}

function edgeDisplay(raw: Record<string, unknown>): Partial<CanvasEdge> & { relation?: string; diagramMode?: string } {
  const { relation, diagramMode, ...input } = raw;
  const parsed = EDGE_DISPLAY.safeParse(input);
  return {
    ...parsed.data,
    ...(relation === 'parent-child' ? { relation } : {}),
    ...(typeof diagramMode === 'string' && DIAGRAM_MODES.has(diagramMode) ? { diagramMode } : {}),
  };
}

// Estimate wrapped Korean/Latin text at the card reading width, including the speaker row.
function discussionCardHeight(turns: MeetingTurn[], title: string) {
  const rows: string[] = [];
  for (const [i, turn] of turns.entries()) {
    const prev = turns[i - 1];
    const who = turn.speakerId || turn.speakerName;
    if (prev && who && who === (prev.speakerId || prev.speakerName) && turn.startMs - prev.startMs <= 6500
      && /[은는을를의]$/u.test(prev.text.trim()) && rows.length) {
      rows[rows.length - 1] += ' ' + (turn.excerpt || turn.text);
    } else rows.push(turn.excerpt || turn.text);
  }
  const lines = (value: string, available: number) => {
    const pixels = Array.from(value).reduce((sum, char) => sum + (/\s/u.test(char) ? 5 : /[ -~]/u.test(char) ? 9 : 16), 0);
    return Math.max(1, Math.ceil(pixels / available));
  };
  return 38 + 24 * lines(title, 265)
    + rows.slice(0, 4).reduce((height, row) => height + 36 + 23 * Math.min(4, lines(row, 215)), 0);
}

function createNode(id: string, raw: Record<string, unknown>, occupied: Iterable<CanvasNode>, turns?: readonly MeetingTurn[]): CanvasNode {
  const display = nodeDisplay(raw, turns);
  let label = text(display.label) ?? text(display.text) ?? text(raw.name) ?? '';
  if (Array.isArray(display.speakerTurns) && /^(회의 시작|관련 발언|회의 발언|discussion|meeting root)$/i.test(label)) {
    const subject = display.text && display.text !== label ? text(display.text) : display.speakerTurns[0]?.text;
    if (typeof subject === 'string' && subject.trim()) label = subject.trim().split('\n')[0]!.slice(0, 40);
  }
  const size = estimateNodeSize(label);
  const width = finite(raw.width) ?? size.width;
  const height = finite(raw.height) ?? size.height;
  const position = isRecord(raw.position) ? raw.position : {};
  const roleType = NODE_TYPE_BY_ROLE[text(display.diagramRole) ?? ''];
  const rawType = typeof raw.type === 'string' && NODE_TYPES.has(raw.type) ? raw.type as CanvasNode['type'] : 'text';
  const node = {
    ...display,
    id,
    type: roleType ?? rawType,
    text: text(display.text) ?? label,
    label,
    x: finite(position.x) ?? finite(raw.x) ?? 0,
    y: finite(position.y) ?? finite(raw.y) ?? 0,
    width: display.speakerTurns ? 320 : width >= 1 ? width : size.width,
    height: Array.isArray(display.speakerTurns) ? discussionCardHeight(display.speakerTurns, label) : height >= 1 ? height : size.height,
  };

  let intersects = false;
  let right = node.x;
  for (const other of occupied) {
    if (other.type === 'group') continue;
    right = Math.max(right, other.x + other.width);
    intersects ||= node.x < other.x + other.width && node.x + node.width > other.x &&
      node.y < other.y + other.height && node.y + node.height > other.y;
  }
  if (intersects) node.x = right + NODE_GAP;
  return node;
}

export function applyMeetingGraphChange({
  current, baseline, result, ownedNodeIds, ownedEdgeIds, additionPrefix = '', turns, chronological,
}: MeetingGraphChange): { nodes: CanvasNode[]; edges: CanvasEdge[]; result: StructuringResult } {
  const nodes = new Map(current.nodes.map(node => [node.id, node]));
  const edges = new Map(current.edges.map(edge => [edge.id, edge]));
  const baselineNodes = new Map(baseline.nodes.map(node => [node.id, node]));
  const baselineEdges = new Map(baseline.edges.map(edge => [edge.id, edge]));
  const additions: StructuringResult['additions'] = [];
  const modifications: StructuringResult['modifications'] = [];
  const removals = new Set<string>();
  const requestedRemovals = Array.isArray(result.removals) ? result.removals : [];

  for (const id of requestedRemovals) {
    const edge = edges.get(id);
    if (edge && ownedEdgeIds.has(id) && isDeepStrictEqual(edge, baselineEdges.get(id))) {
      edges.delete(id);
      removals.add(id);
    }
  }
  for (const id of requestedRemovals) {
    const node = nodes.get(id);
    if (!node || !ownedNodeIds.has(id) || !isDeepStrictEqual(node, baselineNodes.get(id))) continue;
    const incident = [...edges.values()].filter(edge => edge.fromNode === id || edge.toNode === id);
    if (incident.some(edge => !ownedEdgeIds.has(edge.id) || !isDeepStrictEqual(edge, baselineEdges.get(edge.id)))) {
      continue;
    }
    for (const edge of incident) {
      edges.delete(edge.id);
      removals.add(edge.id);
    }
    nodes.delete(id);
    removals.add(id);
  }

  const incoming = Array.isArray(result.additions) ? result.additions : [];
  const newNodeIds = new Map<string, string>();
  const occupiedIds = new Set([...current.nodes.map(node => node.id), ...current.edges.map(edge => edge.id)]);
  const earlierTopics = current.nodes.filter(node => ownedNodeIds.has(node.id) && node.speakerTurns?.length);
  let preceding = earlierTopics.at(-1);
  for (const item of incoming) {
    if (!item || item.type !== 'node' || typeof item.id !== 'string' || !item.id.trim()) continue;
    const id = additionPrefix + item.id;
    if (occupiedIds.has(id)) continue;
    const raw = payload(item.data);
    if (chronological && turns?.length && preceding) {
      raw.position = { x: preceding.x, y: preceding.y + preceding.height + NODE_GAP };
    }
    const node = createNode(id, raw, nodes.values(), turns);
    if (node.speakerTurns?.length) preceding = node;
    occupiedIds.add(id);
    nodes.set(id, node);
    newNodeIds.set(item.id, id);
    additions.push({ id, type: 'node', data: { ...node, position: { x: node.x, y: node.y } } });
  }

  function resolveEndpoint(value: unknown): string | undefined {
    if (typeof value !== 'string') return undefined;
    const newId = newNodeIds.get(value);
    if (newId) return newId;
    return nodes.has(value) && ownedNodeIds.has(value) ? value : undefined;
  }

  for (const item of incoming) {
    if (!item || item.type !== 'edge' || typeof item.id !== 'string' || !item.id.trim()) continue;
    const id = additionPrefix + item.id;
    if (occupiedIds.has(id)) continue;
    const raw = payload(item.data);
    const fromNode = resolveEndpoint(raw.source ?? raw.fromNode);
    const toNode = resolveEndpoint(raw.target ?? raw.toNode);
    if (!fromNode || !toNode || fromNode === toNode) continue;

    const edge: CanvasEdge = {
      edgeType: 'smoothstep', toEnd: 'arrow', ...edgeDisplay(raw), id, fromNode, toNode,
    };
    if (chronological && turns?.length) {
      const from = nodes.get(fromNode)!;
      const to = nodes.get(toNode)!;
      Object.assign(edge, facingSides(from, to));
      const x = from.x + from.width / 2;
      if (Math.abs(from.x - to.x) < 1 && [...nodes.values()].some(n => n.y > Math.min(from.y, to.y)
        && n.y < Math.max(from.y, to.y) && n.x < x && n.x + n.width > x)) {
        edge.fromSide = 'right';
        edge.toSide = 'right';
      }
    }
    occupiedIds.add(id);
    edges.set(id, edge);
    additions.push({ id, type: 'edge', data: { ...edge, source: fromNode, target: toNode } });
  }

  const targets = new Set<string>();
  for (const item of Array.isArray(result.modifications) ? result.modifications : []) {
    if (!item || typeof item.id !== 'string' || targets.has(item.id)) continue;
    const raw = payload(item.updates);
    const node = nodes.get(item.id);
    const edge = edges.get(item.id);
    if (node && ownedNodeIds.has(item.id) && isDeepStrictEqual(node, baselineNodes.get(item.id))) {
      const updates = nodeDisplay(raw, turns, node);
      if (Array.isArray(updates.speakerTurns) && node.speakerTurns && node.height === discussionCardHeight(node.speakerTurns, node.label ?? '')) {
        const height = discussionCardHeight(updates.speakerTurns, text(updates.label) ?? node.label ?? '');
        if (height > node.height && ![...nodes.values()].some(n => n.id !== node.id && n.x < node.x + node.width
          && n.x + n.width > node.x && n.y >= node.y + node.height && n.y < node.y + height + NODE_GAP)) updates.height = height;
      }
      const changed = { ...node, ...updates };
      if (isDeepStrictEqual(node, changed)) continue;
      nodes.set(item.id, changed);
      modifications.push({ id: item.id, updates });
    } else if (edge && ownedEdgeIds.has(item.id) && isDeepStrictEqual(edge, baselineEdges.get(item.id))) {
      const source = raw.fromNode ?? raw.source;
      const target = raw.toNode ?? raw.target;
      const fromNode = source === undefined ? edge.fromNode : resolveEndpoint(source);
      const toNode = target === undefined ? edge.toNode : resolveEndpoint(target);
      if (!fromNode || !toNode || fromNode === toNode || !nodes.has(fromNode) || !nodes.has(toNode)) continue;
      const updates = edgeDisplay(raw);
      const changed = { ...edge, ...updates, fromNode, toNode };
      if (isDeepStrictEqual(edge, changed)) continue;
      edges.set(item.id, changed);
      modifications.push({ id: item.id, updates: { ...updates, fromNode, toNode, source: fromNode, target: toNode } });
    }
    targets.add(item.id);
  }

  return { nodes: [...nodes.values()], edges: [...edges.values()], result: {
    ...result, additions, modifications, removals: [...removals],
  } };
}
