/**
 * Data Transformers
 * Transforms backend DTO formats to frontend types
 *
 * Backend uses JSON Canvas specification format while frontend uses React Flow format.
 * These utilities ensure consistent data transformation across the application.
 */

// MarkerType 값을 직접 상수로 정의 — @xyflow/react 값 import 제거 (번들 분리)
// @xyflow/react MarkerType.ArrowClosed === 'arrowclosed' (runtime value, 변경 없음)
const MARKER_ARROW_CLOSED = 'arrowclosed' as const;

import type { CanvasNode, CanvasEdge, CanvasNodeData, CanvasEdgeData, CanvasNodeType, EdgeEnd } from '@/types/canvas';
import { resolveCanvasColor, CANVAS_COLOR_FALLBACK } from '@/lib/constants/colors';
import type { DiagramType, TransactionType } from '@/types/ai';

type MeetingNodeMetadata = Pick<CanvasNodeData,
  'role' | 'diagramRole' | 'depth' | 'mindmapLevel' | 'sourceTranscriptIds' | 'speakerTurns' | 'sourceQuote' | 'status' | 'meetingAgenda'>;
type MeetingEdgeMetadata = Pick<CanvasEdgeData, 'relation' | 'diagramMode'>;

function meetingNodeMetadata(source: MeetingNodeMetadata): MeetingNodeMetadata {
  const { role, diagramRole, depth, mindmapLevel, sourceTranscriptIds, speakerTurns, sourceQuote, status, meetingAgenda } = source;
  return { role, diagramRole, depth, mindmapLevel, sourceTranscriptIds, speakerTurns, sourceQuote, status, meetingAgenda };
}

/**
 * Backend node DTO structure (JSON Canvas format)
 */
export interface BackendNodeDto extends MeetingNodeMetadata {
  id: string;
  type?: string;
  x: number;
  y: number;
  width?: number;
  height?: number;
  color?: string;
  text?: string;
  file?: string;
  url?: string;
  content?: string;
  label?: string;
  locked?: boolean;
  lockedBy?: {
    userId: string;
    userName: string;
  };
  createdAt?: string;
  updatedAt?: string;
  /** Sequence diagram participant fields */
  participantName?: string;
  participantType?: string;
}

/**
 * Backend edge DTO structure (JSON Canvas format)
 */
export interface BackendEdgeDto extends MeetingEdgeMetadata {
  id: string;
  fromNode: string;
  toNode: string;
  fromSide?: 'top' | 'right' | 'bottom' | 'left';
  toSide?: 'top' | 'right' | 'bottom' | 'left';
  fromEnd?: 'none' | 'arrow';
  toEnd?: 'none' | 'arrow';
  color?: string;
  label?: string;
  /** FE-EDGE-STYLE-001: 4종 지원 (step 추가) */
  edgeType?: 'bezier' | 'straight' | 'smoothstep' | 'step';
  dashed?: boolean;
  /** FE-001 */
  lineStyle?: 'solid' | 'dotted' | 'dashed';
  lineWidth?: 'thin' | 'medium' | 'thick';
  direction?: 'none' | 'forward' | 'both';
}

/**
 * Backend diagram type mapping
 */
const DIAGRAM_TYPE_MAP: Record<string, DiagramType> = {
  'flowchart': 'flowchart',
  'mindmap': 'mindmap',
  'sequence': 'sequence',
  'erd': 'erd',
  'architecture': 'architecture',
  'wireframe': 'wireframe',
  'process': 'process',
  'orgchart': 'orgchart',
  'org_chart': 'orgchart', // Legacy support
  'timeline': 'timeline',
  'custom': 'custom',
};

/**
 * Backend transaction type mapping
 */
const TRANSACTION_TYPE_MAP: Record<string, TransactionType> = {
  'purchase': 'purchase',
  'usage': 'usage',
  'deduction': 'deduction',
  'addition': 'addition',
  'refund': 'refund',
  'bonus': 'bonus',
  'subscription': 'subscription',
  'expired': 'expired',
};

/**
 * Default sizes per diagramRole.
 * width/height가 undefined일 때 역할 기반 기본 크기를 적용 (이슈 #57 End 노드 크기 불일치 수정).
 */
const DIAGRAM_ROLE_SIZES: Record<string, { width: number; height: number }> = {
  'flowchart-start':    { width: 120, height: 48 },
  'flowchart-end':      { width: 120, height: 48 },
  'flowchart-process':  { width: 200, height: 80 },
  'flowchart-decision': { width: 160, height: 100 },
  'mindmap-root':       { width: 200, height: 80 },
  'mindmap-branch':     { width: 160, height: 60 },
};

/**
 * Valid node type set.
 * NODE-SAVE-001: sticky, embed, markdown 포함 — 누락 시 BE에서 로드한 해당 타입 노드가
 * 'text'로 강제 변환되어 저장 내용이 유실됨.
 * 다이어그램별 커스텀 노드 타입도 포함 (이슈 #33).
 */
const VALID_NODE_TYPES = new Set([
  'text',
  'file',
  'link',
  'group',
  'sticky',
  'embed',
  'markdown',
  // ERD
  'erd-entity',
  // Flowchart
  'flowchart-decision',
  'flowchart-start',
  'flowchart-end',
  // Mindmap
  'mindmap-root',
  'mindmap-branch',
  'mindmap-leaf',
  // Sequence
  'sequence-participant',
  // Org Chart
  'org-profile',
  // Flowchart (additional)
  'flowchart-process',
  // Timeline
  'timeline-event',
  'timeline-milestone',
]);

/**
 * Type guard for valid node types
 */
function isValidNodeType(type: string | undefined): type is CanvasNodeType {
  return VALID_NODE_TYPES.has(type as string);
}

/**
 * Type guard for valid canvas colors
 */
function isValidCanvasColor(color: string | undefined): color is '1' | '2' | '3' | '4' | '5' | '6' {
  return color === '1' || color === '2' || color === '3' || color === '4' || color === '5' || color === '6';
}

/**
 * Transform backend node DTO to React Flow CanvasNode
 */
export function transformNodeFromBackend(dto: BackendNodeDto): CanvasNode {
  const nodeType = isValidNodeType(dto.type) ? dto.type : 'text';

  const data: CanvasNodeData = {
    type: nodeType,
    color: isValidCanvasColor(dto.color) ? dto.color : undefined,
    text: dto.text,
    file: dto.file,
    url: dto.url,
    // NODE-SAVE-001: content 필드 복원 — markdown 노드 저장/로드에 필요
    content: dto.content,
    label: dto.label,
    locked: dto.locked,
    lockedBy: dto.lockedBy,
    createdAt: dto.createdAt,
    updatedAt: dto.updatedAt,
    ...meetingNodeMetadata(dto),
    participantName: dto.participantName,
    participantType: dto.participantType,
  };

  // #57: diagramRole 기반 기본 크기 적용
  // BE가 role-specific 크기를 보내지 않고 generic 200x80을 보낸 경우에도 보정
  const roleSize = dto.diagramRole ? DIAGRAM_ROLE_SIZES[dto.diagramRole] : undefined;
  const isGenericDefault = dto.width === 200 && dto.height === 80;
  const width = roleSize && (!dto.width || isGenericDefault) ? roleSize.width : (dto.width ?? 200);
  const height = roleSize && (!dto.height || isGenericDefault) ? roleSize.height : (dto.height ?? 80);

  return {
    id: dto.id,
    type: nodeType,
    position: {
      x: dto.x,
      y: dto.y,
    },
    data,
    width,
    height,
    // FE-GROUP-001: 그룹 노드는 자식 카드보다 낮은 z-index → 카드가 그룹 위에 렌더링
    zIndex: nodeType === 'group' ? -1 : 0,
    style: {
      width,
      height,
    },
  };
}

/**
 * Type guard for valid edge end types
 */
function isValidEdgeEnd(end: string | undefined): end is EdgeEnd {
  return end === 'none' || end === 'arrow';
}

/**
 * Transform backend edge DTO to React Flow CanvasEdge
 */
export function transformEdgeFromBackend(dto: BackendEdgeDto): CanvasEdge {
  const data: CanvasEdgeData = {
    label: dto.label,
    color: dto.color,
    relation: dto.relation,
    diagramMode: dto.diagramMode,
    fromSide: dto.fromSide,
    toSide: dto.toSide,
    fromEnd: isValidEdgeEnd(dto.fromEnd) ? dto.fromEnd : undefined,
    toEnd: isValidEdgeEnd(dto.toEnd) ? dto.toEnd : undefined,
    edgeType: dto.edgeType,
    dashed: dto.dashed,
    lineStyle: dto.lineStyle,
    lineWidth: dto.lineWidth,
    direction: dto.direction,
  };

  return {
    id: dto.id,
    source: dto.fromNode,
    target: dto.toNode,
    sourceHandle: dto.fromSide,
    targetHandle: dto.toSide,
    data,
    label: dto.label,
    type: 'default',
    markerStart: undefined,
    markerEnd: dto.toEnd === 'arrow'
      ? {
          type: MARKER_ARROW_CLOSED,
          color: resolveCanvasColor(dto.color, CANVAS_COLOR_FALLBACK),
        }
      : undefined,
  };
}

/**
 * Transform backend diagram type to frontend DiagramType
 */
export function transformDiagramType(backend: string): DiagramType {
  const normalized = backend.toLowerCase();
  return DIAGRAM_TYPE_MAP[normalized] || 'custom';
}

/**
 * Transform backend transaction type to frontend TransactionType
 */
export function transformTransactionType(backend: string): TransactionType {
  const normalized = backend.toLowerCase();
  return TRANSACTION_TYPE_MAP[normalized] || 'usage';
}

/**
 * Transform an array of backend nodes to React Flow nodes
 * FE-GROUP-001: 그룹 노드를 배열 앞으로 정렬 → DOM 순서상 자식 노드보다 먼저 렌더링되어 z-index 레이어 정상화
 */
export function transformNodesFromBackend(dtos: BackendNodeDto[]): CanvasNode[] {
  const sorted = [...dtos].sort((a, b) => {
    if (a.type === 'group' && b.type !== 'group') return -1;
    if (a.type !== 'group' && b.type === 'group') return 1;
    return 0;
  });
  return sorted.map(transformNodeFromBackend);
}

/**
 * Transform an array of backend edges to React Flow edges
 */
export function transformEdgesFromBackend(dtos: BackendEdgeDto[]): CanvasEdge[] {
  return dtos.map(transformEdgeFromBackend);
}

/**
 * Check if a node DTO needs transformation (has JSON Canvas format)
 */
export function needsNodeTransformation(data: unknown): data is BackendNodeDto {
  if (!data || typeof data !== 'object') return false;
  const obj = data as Record<string, unknown>;
  // JSON Canvas format uses x/y directly, React Flow uses position: {x, y}
  return typeof obj.x === 'number' && typeof obj.y === 'number' && !('position' in obj);
}

/**
 * Type guard to check if data is already a CanvasNode
 */
function isCanvasNode(data: unknown): data is CanvasNode {
  if (!data || typeof data !== 'object') return false;
  const obj = data as Record<string, unknown>;
  return (
    typeof obj.id === 'string' &&
    typeof obj.type === 'string' &&
    obj.position !== undefined &&
    typeof obj.position === 'object' &&
    obj.data !== undefined &&
    typeof obj.data === 'object'
  );
}

/**
 * Check if an edge DTO needs transformation (has JSON Canvas format)
 */
export function needsEdgeTransformation(data: unknown): data is BackendEdgeDto {
  if (!data || typeof data !== 'object') return false;
  const obj = data as Record<string, unknown>;
  // JSON Canvas format uses fromNode/toNode, React Flow uses source/target
  return typeof obj.fromNode === 'string' && typeof obj.toNode === 'string';
}

/**
 * Type guard to check if data is already a CanvasEdge
 */
function isCanvasEdge(data: unknown): data is CanvasEdge {
  if (!data || typeof data !== 'object') return false;
  const obj = data as Record<string, unknown>;
  return (
    typeof obj.id === 'string' &&
    typeof obj.source === 'string' &&
    typeof obj.target === 'string'
  );
}

/**
 * Smart transform that checks format and transforms if needed
 */
export function smartTransformNode(data: unknown): CanvasNode {
  if (needsNodeTransformation(data)) {
    return transformNodeFromBackend(data);
  }
  // Validate it's a CanvasNode before returning
  if (isCanvasNode(data)) {
    return data;
  }
  // Fallback: create a minimal valid node
  throw new Error('Invalid node data: must be either BackendNodeDto or CanvasNode');
}

/**
 * Smart transform that checks format and transforms if needed
 */
export function smartTransformEdge(data: unknown): CanvasEdge {
  if (needsEdgeTransformation(data)) {
    return transformEdgeFromBackend(data);
  }
  // Validate it's a CanvasEdge before returning
  if (isCanvasEdge(data)) {
    return data;
  }
  // Fallback: throw error for invalid data
  throw new Error('Invalid edge data: must be either BackendEdgeDto or CanvasEdge');
}

/**
 * Transform React Flow CanvasNode to backend node DTO
 * Inverse transformation for sending data to the backend
 */
export function transformNodeToBackend(node: CanvasNode): BackendNodeDto {
  return {
    id: node.id,
    type: node.type,
    x: node.position.x,
    y: node.position.y,
    width: node.width,
    height: node.height,
    color: node.data.color,
    text: node.data.text,
    file: node.data.file,
    url: node.data.url,
    // NODE-SAVE-001: content 필드 포함 — markdown 노드 저장에 필요
    content: node.data.content,
    label: node.data.label,
    locked: node.data.locked,
    lockedBy: node.data.lockedBy,
    createdAt: node.data.createdAt,
    updatedAt: node.data.updatedAt,
    ...meetingNodeMetadata(node.data),
    participantName: node.data.participantName,
    participantType: node.data.participantType,
  };
}

/**
 * Transform React Flow CanvasEdge to backend edge DTO
 * Inverse transformation for sending data to the backend
 */
export function transformEdgeToBackend(edge: CanvasEdge): BackendEdgeDto {
  // Extract label - React Flow's edge.label can be ReactNode, we need string
  const label = edge.data?.label || (typeof edge.label === 'string' ? edge.label : undefined);

  return {
    id: edge.id,
    fromNode: edge.source,
    toNode: edge.target,
    fromSide: edge.data?.fromSide || (isValidNodeSide(edge.sourceHandle) ? edge.sourceHandle : undefined),
    toSide: edge.data?.toSide || (isValidNodeSide(edge.targetHandle) ? edge.targetHandle : undefined),
    fromEnd: edge.data?.fromEnd,
    toEnd: edge.data?.toEnd,
    color: edge.data?.color,
    label,
    relation: edge.data?.relation,
    diagramMode: edge.data?.diagramMode,
    edgeType: edge.data?.edgeType,
    dashed: edge.data?.dashed,
    lineStyle: edge.data?.lineStyle,
    lineWidth: edge.data?.lineWidth,
    direction: edge.data?.direction,
  };
}

/**
 * Transform an array of React Flow nodes to backend node DTOs
 */
export function transformNodesToBackend(nodes: CanvasNode[]): BackendNodeDto[] {
  return nodes.map(transformNodeToBackend);
}

/**
 * Transform an array of React Flow edges to backend edge DTOs
 */
export function transformEdgesToBackend(edges: CanvasEdge[]): BackendEdgeDto[] {
  return edges.map(transformEdgeToBackend);
}

// ============================================================================
// JSON Canvas Format Types and Converters
// (moved from canvas.ts — #844)
// ============================================================================

/**
 * JSON Canvas node format (specification-compliant)
 */
export interface JSONCanvasNode extends MeetingNodeMetadata {
  id: string;
  type: CanvasNodeType;
  x: number;
  y: number;
  width: number;
  height: number;
  color?: string;
  text?: string;
  file?: string;
  url?: string;
  content?: string;
  label?: string;
  participantName?: string;
  participantType?: string;
}

/**
 * JSON Canvas edge format (specification-compliant)
 */
export interface JSONCanvasEdge extends MeetingEdgeMetadata {
  id: string;
  fromNode: string;
  toNode: string;
  fromSide?: 'top' | 'right' | 'bottom' | 'left';
  toSide?: 'top' | 'right' | 'bottom' | 'left';
  fromEnd?: 'none' | 'arrow';
  toEnd?: 'none' | 'arrow';
  color?: string;
  label?: string;
  /** FE-EDGE-STYLE-001: 4종 지원 (step 추가) */
  edgeType?: 'bezier' | 'straight' | 'smoothstep' | 'step';
  dashed?: boolean;
  /** FE-001: 선 종류 */
  lineStyle?: 'solid' | 'dotted' | 'dashed';
  /** FE-001: 선 굵기 */
  lineWidth?: 'thin' | 'medium' | 'thick';
  /** FE-001: 방향 */
  direction?: 'none' | 'forward' | 'both';
}

/**
 * JSON Canvas format (specification-compliant)
 */
export interface JSONCanvasFormat {
  nodes: JSONCanvasNode[];
  edges: JSONCanvasEdge[];
}

/**
 * Convert React Flow node to JSON Canvas format
 */
export function toJSONCanvasNode(node: CanvasNode): JSONCanvasNode {
  const nodeType = node.data.type;

  // NODE-SAVE-001: 타입별로 의미 있는 필드만 전송
  const hasText = !['file', 'link', 'embed', 'group'].includes(nodeType);
  const hasUrl = nodeType === 'link' || nodeType === 'embed';
  const hasFile = nodeType === 'file';
  const hasContent = nodeType === 'markdown';
  const hasParticipant = nodeType === 'sequence-participant';

  return {
    id: node.id,
    type: nodeType,
    x: node.position.x,
    y: node.position.y,
    width: (node.measured?.width ?? node.width) || 200,
    height: (node.measured?.height ?? node.height) || 100,
    color: node.data.color,
    text: hasText
      ? (typeof node.data.text === 'string' ? node.data.text : '')
      : undefined,
    file: hasFile ? (node.data.file || undefined) : undefined,
    url: hasUrl ? (node.data.url || undefined) : undefined,
    content: hasContent ? node.data.content : undefined,
    label: node.data.label,
    ...meetingNodeMetadata(node.data),
    participantName: hasParticipant
      ? (typeof node.data.participantName === 'string' ? node.data.participantName : undefined)
      : undefined,
    participantType: hasParticipant
      ? (typeof node.data.participantType === 'string' ? node.data.participantType : undefined)
      : undefined,
  };
}

/**
 * Convert JSON Canvas node to React Flow format
 */
export function fromJSONCanvasNode(node: JSONCanvasNode): CanvasNode {
  return {
    id: node.id,
    type: node.type,
    position: { x: node.x, y: node.y },
    data: {
      type: node.type,
      color: node.color && ['1', '2', '3', '4', '5', '6'].includes(node.color)
        ? (node.color as '1' | '2' | '3' | '4' | '5' | '6')
        : undefined,
      text: node.text,
      file: node.file,
      url: node.url,
      content: node.content,
      label: node.label,
      ...meetingNodeMetadata(node),
      participantName: node.type === 'sequence-participant' ? node.participantName : undefined,
      participantType: node.type === 'sequence-participant' ? node.participantType : undefined,
    },
    width: node.width,
    height: node.height,
    style: {
      width: node.width,
      height: node.height,
    },
  };
}

/** Map side to React Flow handle position */
const sideToHandle: Record<string, string> = {
  top: 'top',
  right: 'right',
  bottom: 'bottom',
  left: 'left',
};

function isValidNodeSide(side: string | null | undefined): side is 'top' | 'right' | 'bottom' | 'left' {
  return side === 'top' || side === 'right' || side === 'bottom' || side === 'left';
}

/**
 * Convert React Flow edge to JSON Canvas format
 */
export function toJSONCanvasEdge(edge: CanvasEdge): JSONCanvasEdge {
  return {
    id: edge.id,
    fromNode: edge.source,
    toNode: edge.target,
    fromSide: isValidNodeSide(edge.sourceHandle) ? edge.sourceHandle : edge.data?.fromSide,
    toSide: isValidNodeSide(edge.targetHandle) ? edge.targetHandle : edge.data?.toSide,
    fromEnd: edge.data?.fromEnd,
    toEnd: edge.data?.toEnd,
    color: edge.data?.color,
    label: edge.data?.label,
    relation: edge.data?.relation,
    diagramMode: edge.data?.diagramMode,
    edgeType: edge.data?.edgeType,
    dashed: edge.data?.dashed,
    lineStyle: edge.data?.lineStyle,
    lineWidth: edge.data?.lineWidth,
    direction: edge.data?.direction,
  };
}

/**
 * Convert JSON Canvas edge to React Flow format
 */
export function fromJSONCanvasEdge(edge: JSONCanvasEdge): CanvasEdge {
  return {
    id: edge.id,
    source: edge.fromNode,
    target: edge.toNode,
    sourceHandle: edge.fromSide ? sideToHandle[edge.fromSide] : undefined,
    targetHandle: edge.toSide ? sideToHandle[edge.toSide] : undefined,
    type: 'default',
    data: {
      color: edge.color,
      label: edge.label,
      relation: edge.relation,
      diagramMode: edge.diagramMode,
      fromSide: edge.fromSide,
      toSide: edge.toSide,
      fromEnd: edge.fromEnd,
      toEnd: edge.toEnd,
      edgeType: edge.edgeType,
      dashed: edge.dashed,
      lineStyle: edge.lineStyle,
      lineWidth: edge.lineWidth,
      direction: edge.direction,
    },
  };
}

/**
 * Convert React Flow canvas to JSON Canvas format
 */
export function toJSONCanvas(nodes: CanvasNode[], edges: CanvasEdge[]): JSONCanvasFormat {
  return {
    nodes: nodes.map(toJSONCanvasNode),
    edges: edges.map(toJSONCanvasEdge),
  };
}

/**
 * Convert JSON Canvas to React Flow format
 */
export function fromJSONCanvas(canvas: JSONCanvasFormat): {
  nodes: CanvasNode[];
  edges: CanvasEdge[];
} {
  return {
    nodes: canvas.nodes.map(fromJSONCanvasNode),
    edges: canvas.edges.map(fromJSONCanvasEdge),
  };
}
