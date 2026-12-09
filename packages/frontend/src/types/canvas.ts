import type { Node, Edge, Viewport } from '@xyflow/react';

/**
 * Canvas node types following JSON Canvas specification,
 * extended with diagram-specific custom node types (issue #33).
 *
 * **참고: `packages/shared/src/canvas-types.ts`의 CanvasNodeType과 별개로 유지.**
 * 공유 타입에는 `'draw'`가 포함되지 않음 — `'draw'`는 frontend-only(클라이언트 측
 * 자유 드로잉 노드, 영속화는 별도 paths 직렬화로 처리)이기 때문에 backend DTO에
 * 추가하지 않는다. 다른 타입을 추가/변경할 땐 두 파일을 모두 갱신.
 */
export type CanvasNodeType =
  // Base
  | 'text'
  | 'file'
  | 'link'
  | 'group'
  | 'sticky'
  | 'embed'
  | 'markdown'
  // ERD
  | 'erd-entity'
  // Flowchart
  | 'flowchart-decision'
  | 'flowchart-start'
  | 'flowchart-end'
  // Mindmap
  | 'mindmap-root'
  | 'mindmap-branch'
  | 'mindmap-leaf'
  // Sequence
  | 'sequence-participant'
  // Org Chart
  | 'org-profile'
  // Flowchart (additional)
  | 'flowchart-process'
  // Timeline
  | 'timeline-event'
  | 'timeline-milestone'
  // Drawing (#1057) — frontend-only, shared 타입에 없음
  | 'draw';

/**
 * 런타임 검증용 CanvasNodeType 멤버 집합 — 외부 입력(AI 응답, 가져오기 등)을
 * `CanvasNodeType`로 다룰 때 사용.
 */
export const CANVAS_NODE_TYPES = [
  'text', 'file', 'link', 'group', 'sticky', 'embed', 'markdown',
  'erd-entity',
  'flowchart-decision', 'flowchart-start', 'flowchart-end', 'flowchart-process',
  'mindmap-root', 'mindmap-branch', 'mindmap-leaf',
  'sequence-participant',
  'org-profile',
  'timeline-event', 'timeline-milestone',
  'draw',
] as const satisfies readonly CanvasNodeType[];

export function isCanvasNodeType(value: unknown): value is CanvasNodeType {
  return typeof value === 'string' && (CANVAS_NODE_TYPES as readonly string[]).includes(value);
}

/**
 * Canvas color palette (1-6)
 */
export type CanvasColor = '1' | '2' | '3' | '4' | '5' | '6';

/**
 * Side of a node for edge connections
 */
export type NodeSide = 'top' | 'right' | 'bottom' | 'left';

/**
 * Edge end style
 */
export type EdgeEnd = 'none' | 'arrow';

/**
 * Edge line style — FE-001
 */
export type EdgeLineStyle = 'solid' | 'dotted' | 'dashed';

/**
 * Edge line width — FE-001
 * thin: 1px / medium: 2px / thick: 4px
 */
export type EdgeLineWidth = 'thin' | 'medium' | 'thick';

/**
 * Edge direction — FE-001
 * none: 화살표 없음(─) / forward: 단방향(→) / both: 양방향(↔)
 */
export type EdgeDirection = 'none' | 'forward' | 'both';

/**
 * Canvas node data extending React Flow's Node
 * Added index signature to be compatible with React Flow's Record<string, unknown>
 */
export interface CanvasNodeData extends Record<string, unknown> {
  type: CanvasNodeType;
  color?: CanvasColor;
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
  /** Diagram-role visual hint injected by AI — drives CSS branching in TextNode */
  diagramRole?: string;
  // ── Diagram-specific fields (optional, set by AI or layout engine) ────────
  /** Mindmap node level: root / branch / leaf */
  mindmapLevel?: 'root' | 'branch' | 'leaf';
  /** Mindmap/tree depth (0 = root) */
  depth?: number;
  sourceTranscriptIds?: string[];
  meetingAgenda?: {
    kind: 'topic' | 'detail' | 'check' | 'insight';
    tone: 'cyan' | 'violet';
    note?: { implication: string; rationale: string; question: string };
  };
  speakerTurns?: Array<{
    id: string; startMs: number; text: string; speakerId: string | null; speakerName: string | null;
    excerpt?: string;
  }>;
  sourceQuote?: string;
  status?: string;
  /** ERD entity fields */
  entityFields?: Array<{ name: string; type: string; isPrimary?: boolean; isNullable?: boolean }>;
  /** Sequence diagram participant name */
  participantName?: string;
  /** Sequence diagram participant type (actor | system | database | external) */
  participantType?: string;
  /** Sequence diagram lifeline SVG height (computed by layout engine) */
  lifelineHeight?: number;
  /** Org chart profile fields */
  role?: string;
  department?: string;
  avatarUrl?: string;
  /** Collapsed state for nodes with children */
  collapsed?: boolean;
  /** #942: AI 생성 노드 여부 — 진입 글로우 배지에 활용 */
  aiGenerated?: boolean;
  /** #1147: Meeting mention count — node size scales with this value */
  mentionCount?: number;
  /** #1147: AI-generated summary of all mentions for this node */
  mentionSummary?: string;
  /** #1147: Per-round mention snippets from meeting analysis */
  mentions?: MentionEntry[];
}

/**
 * #1147: Single mention entry from meeting analysis (per structuring round)
 */
export interface MentionEntry {
  /** Structuring round number (1-based) */
  round: number;
  /** Transcript snippet that references this node */
  snippet: string;
  /** ms from meeting start */
  timestamp?: number;
  /** Speaker name if diarization is available */
  speakerName?: string;
}

/**
 * Canvas edge data extending React Flow's Edge
 * Added index signature to be compatible with React Flow's Record<string, unknown>
 */
export interface CanvasEdgeData extends Record<string, unknown> {
  label?: string;
  color?: string;
  relation?: string;
  diagramMode?: string;
  fromSide?: NodeSide;
  toSide?: NodeSide;
  fromEnd?: EdgeEnd;
  toEnd?: EdgeEnd;
  /** Edge rendering type hint (e.g., 'straight' for sequence diagrams) */
  /** FE-EDGE-STYLE-001: 엣지 경로 타입 — bezier(곡선) / straight(직선) / smoothstep(부드러운꺽은선) / step(직각꺽은선) */
  edgeType?: 'bezier' | 'straight' | 'smoothstep' | 'step';
  /** Whether the edge should be rendered as a dashed line — 하위 호환 유지 (lineStyle로 대체) */
  dashed?: boolean;
  /** 선 종류: 실선 / 점선 / 대시선 (FE-001) */
  lineStyle?: EdgeLineStyle;
  /** 선 굵기: thin(1px) / medium(2px) / thick(4px) (FE-001) */
  lineWidth?: EdgeLineWidth;
  /** 방향: none(─) / forward(→) / both(↔) (FE-001) */
  direction?: EdgeDirection;
}

/**
 * Canvas node type for React Flow
 */
export type CanvasNode = Node<CanvasNodeData, CanvasNodeType>;

/**
 * Canvas edge type for React Flow
 */
export type CanvasEdge = Edge<CanvasEdgeData>;

/**
 * Canvas status enum (matches backend CanvasStatus)
 */
export type CanvasStatus = 'active' | 'archived' | 'deleted';

/**
 * Canvas document structure (matches backend CanvasResponseDto)
 */
export interface CanvasDocument {
  id: string;
  name: string;
  description?: string | null;
  ownerId: string;
  folderId?: string | null;
  nodes: CanvasNode[];
  edges: CanvasEdge[];
  viewport: Viewport;
  settings: CanvasSettings;
  status: CanvasStatus;
  isPublic: boolean;
  publicSlug?: string | null;
  thumbnailUrl?: string | null;
  version: number;
  createdAt: string;
  updatedAt: string;
  owner?: {
    id: string;
    name: string;
    avatar?: string | null;
  };
  folder?: {
    id: string;
    name: string;
  } | null;
}

/**
 * Canvas list item structure (matches backend CanvasListItemDto)
 * Unlike CanvasDocument, this has nodeCount/edgeCount instead of full arrays.
 */
export interface CanvasListItem {
  id: string;
  name: string;
  description?: string | null;
  status: CanvasStatus;
  isPublic: boolean;
  thumbnailUrl?: string | null;
  nodeCount: number;
  edgeCount: number;
  createdAt: string;
  updatedAt: string;
  folderId?: string | null;
  owner?: {
    id: string;
    name: string;
    avatar?: string | null;
  };
  folder?: {
    id: string;
    name: string;
  } | null;
}

/**
 * Canvas settings (matches backend CanvasSettings)
 */
export interface CanvasSettings {
  gridEnabled?: boolean;
  gridSize?: number;
  snapToGrid?: boolean;
  showMinimap?: boolean;
  defaultNodeWidth?: number;
  defaultNodeHeight?: number;
  theme?: 'light' | 'dark' | 'auto';
  /** #78: Diagram type detected/set by AI generation or user */
  diagramType?: 'flowchart' | 'mindmap' | 'erd' | 'sequence' | 'orgchart' | 'timeline' | 'architecture' | 'custom';
}

/**
 * Canvas operation types for real-time sync
 * Unified with collaboration OperationType
 */
export type CanvasOperationType =
  | 'node:create'     // Unified: was 'node:add'
  | 'node:update'
  | 'node:delete'
  | 'node:move'       // Added from collaboration
  | 'node:lock'       // Canvas-specific
  | 'node:unlock'     // Canvas-specific
  | 'edge:create'     // Unified: was 'edge:add'
  | 'edge:update'
  | 'edge:delete'
  | 'canvas:update'   // Added from collaboration
  | 'viewport:update';

/**
 * Canvas operation payload
 */
export interface CanvasOperation {
  type: CanvasOperationType;
  payload: unknown;
  userId: string;
  timestamp: number;
}

// Note: CursorPosition is now defined in collaboration.ts for more comprehensive typing
