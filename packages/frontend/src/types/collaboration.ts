/**
 * Collaboration Types
 * Types for real-time collaboration features
 */

import type { CanvasNode, CanvasEdge } from './canvas';

/**
 * Participant in a canvas session
 */
export interface Participant {
  id: string;
  name: string;
  email: string;
  avatarUrl?: string;
  color: string; // Assigned color for cursor/selection
  joinedAt: Date;
  isOnline: boolean;
  lastActiveAt: Date;
  status?: ParticipantStatus;
}

/**
 * Participant activity status
 */
export type ParticipantStatus = 'active' | 'away' | 'idle';

/**
 * Cursor position for a user
 */
export interface CursorPosition {
  x: number;
  y: number;
  userId: string;
  userName: string;
  color: string;
  timestamp: number;
}

/**
 * Selection state for a user
 */
export interface Selection {
  userId: string;
  nodeIds: string[];
  edgeIds: string[];
}

/**
 * Operation for canvas synchronization (loose / wire shape).
 *
 * Wire에서 도착한 단계는 data가 `unknown`이므로 기존 호환을 위해 이 인터페이스를
 * 유지한다. handler에서 type 디스크리미네이터로 narrow하려면 `NarrowedOperation`을
 * 쓰거나 `narrowOperation()` 가드를 호출한다.
 *
 * shared 패키지의 동일 정의(`@d-sket/shared` `operation-types.ts`)와 동기 유지.
 */
export interface Operation {
  id: string;
  type: OperationType;
  target: string;
  data: unknown;
  userId: string;
  timestamp: number;
  version: number;
  versionNonce?: number; // 동일 version에서 동시 편집 구분용
}

/** Node/edge 페이로드는 wire format(JSON Canvas flat shape) baseline */
export interface NodePayload {
  id: string;
  type?: string;
  x?: number;
  y?: number;
  width?: number;
  height?: number;
  [key: string]: unknown;
}

export interface EdgePayload {
  id: string;
  fromNode: string;
  toNode: string;
  [key: string]: unknown;
}

export interface PositionPayload {
  x: number;
  y: number;
}

export interface CanvasUpdatePayload {
  name?: string;
  description?: string;
  viewport?: Record<string, unknown>;
  settings?: Record<string, unknown>;
  [key: string]: unknown;
}

export interface OperationDataByType {
  'node:create': NodePayload;
  'node:update': Partial<NodePayload>;
  'node:delete': null;
  'node:move': PositionPayload;
  'edge:create': EdgePayload;
  'edge:update': Partial<EdgePayload>;
  'edge:delete': null;
  'canvas:update': CanvasUpdatePayload;
}

/**
 * Discriminated union — type 키로 data를 narrow.
 *
 *   switch (op.type) {
 *     case 'node:move':     op.data.x // PositionPayload
 *     case 'node:delete':   op.data    // null
 *     case 'canvas:update': op.data.name // string | undefined
 *   }
 *
 * `Operation`(loose)에서 시작했다면 `narrowOperation(op)`로 전환.
 */
export type NarrowedOperation = {
  [K in OperationType]: {
    id: string;
    type: K;
    target: string;
    data: OperationDataByType[K];
    userId: string;
    timestamp: number;
    version: number;
    versionNonce?: number;
  };
}[OperationType];

/**
 * loose `Operation`을 NarrowedOperation으로 좁힌다 — data 페이로드는 type을 따라
 * 캐스트만 적용(런타임 검증 X). 신뢰할 수 없는 외부 입력엔 BE/FE 모두 별도 runtime
 * 가드(`isCanvasNode` 등)와 함께 사용해야 한다.
 */
export function narrowOperation(op: Operation): NarrowedOperation {
  return op as NarrowedOperation;
}

/** 특정 op.type 좁히기 type guard — Operation/NarrowedOperation 모두 적용 가능 */
export function isOperationOfType<T extends OperationType>(
  op: { type: OperationType },
  type: T,
): op is NarrowedOperation & { type: T } {
  return op.type === type;
}

/**
 * Operation types
 */
export type OperationType =
  | 'node:create'
  | 'node:update'
  | 'node:delete'
  | 'node:move'
  | 'edge:create'
  | 'edge:update'
  | 'edge:delete'
  | 'canvas:update';

/**
 * Conflict during merge
 */
export interface Conflict {
  id: string;
  localOperation: Operation;
  remoteOperation: Operation;
  type: ConflictType;
  affectedNodeId?: string;
  description?: string;
}

/**
 * Conflict type
 */
export type ConflictType = 'content' | 'position' | 'delete';

/**
 * Connection state enum
 */
export type ConnectionState = 'connected' | 'connecting' | 'reconnecting' | 'disconnected';

/**
 * WebSocket events sent from client to server
 */
export interface ClientToServerEvents {
  /**
   * canvasId: 캔버스 입장/재입장
   * fromVersion: 클라이언트의 마지막 서버 버전 (#1093: 재연결 갭 보정 — BE가 delta 전송에 활용)
   */
  'canvas:join': (data: { canvasId: string; fromVersion?: number }) => void;
  'canvas:leave': (data: { canvasId: string }) => void;
  'cursor:move': (data: { canvasId: string; position: { x: number; y: number } }) => void;
  'selection:change': (data: { canvasId: string; nodeIds: string[]; edgeIds: string[] }) => void;
  'operation:apply': (data: { canvasId: string; operation: Operation }) => void;
  'presence:update': (data: { canvasId: string; status: ParticipantStatus }) => void;
  // Meeting events
  'meeting:start': (
    data: { canvasId: string; title: string; language: string; options: { transcriptEnabled: boolean; summaryEnabled: boolean; mindmapMode?: boolean } },
    callback?: (response: { success: boolean; session?: { id: string } }) => void
  ) => void;
  'meeting:pause': (data: { sessionId: string }) => void;
  'meeting:resume': (data: { sessionId: string }) => void;
  'meeting:end': (data: { sessionId: string }) => void;
  'meeting:transcript': (data: { sessionId: string; transcript: { text: string; startMs: number; endMs: number; confidence: number }; mindmapMode?: boolean }) => void;
  'meeting:join': (data: { sessionId: string }) => void;
}

/**
 * BE Participant shape (used in participants:update event)
 * Different from FE Participant which uses id/name/email/color
 */
export interface WsParticipant {
  userId: string;
  socketId: string;
  userName: string;
  userAvatar: string | null;
  joinedAt: number;
  cursor?: { x: number; y: number };
  selection?: { nodes: string[]; edges: string[] };
}

/**
 * History operation summary (used in history:undone / history:redone events)
 */
export interface WsHistoryOperation {
  id: string;
  type: string;
  target: string;
}

/**
 * WebSocket events received from server
 */
export interface ServerToClientEvents {
  'canvas:joined': (data: { participants: Participant[]; version: number }) => void;
  'canvas:left': (data: { userId: string }) => void;
  'participant:joined': (data: { participant: Participant }) => void;
  'participant:left': (data: { userId: string }) => void;
  'cursor:moved': (data: { userId: string; position: CursorPosition }) => void;
  'selection:changed': (data: { userId: string; selection: Selection }) => void;
  'operation:applied': (data: { operation: Operation; version: number }) => void;
  'operation:conflict': (data: { conflict: Conflict }) => void;
  'presence:updated': (data: { userId: string; status: ParticipantStatus }) => void;
  'sync:state': (data: { nodes: unknown[]; edges: unknown[]; version: number }) => void;
  error: (data: { message: string; code?: string }) => void;

  // Node operation events (broadcast to other participants)
  'node:created': (data: { node: CanvasNode; userId: string; version: number }) => void;
  'node:updated': (data: { node: Partial<CanvasNode> & { id: string }; userId: string; version: number }) => void;
  'node:deleted': (data: { nodeId: string; userId: string; version: number }) => void;
  'node:moved': (data: { nodeId: string; position: { x: number; y: number }; userId: string; version: number }) => void;

  // Edge operation events (broadcast to other participants)
  'edge:created': (data: { edge: CanvasEdge; userId: string; version: number }) => void;
  'edge:updated': (data: { edge: Partial<CanvasEdge> & { id: string }; userId: string; version: number }) => void;
  'edge:deleted': (data: { edgeId: string; userId: string; version: number }) => void;

  // Canvas-level events
  'canvas:updated': (data: { name?: string; settings?: Record<string, unknown>; userId: string; version: number }) => void;

  // Participants list refresh (replaces individual joined/left events)
  'participants:update': (data: { participants: WsParticipant[] }) => void;

  // Sync events
  'sync:required': (data: { reason: string }) => void;

  // Operation rejection (server could not apply — trigger re-sync)
  'operation:rejected': (data: { operationId: string; reason: string }) => void;

  // History events (other users' undo/redo/restore)
  'history:undone': (data: { userId: string; operation: WsHistoryOperation | null; version: number; timestamp: number }) => void;
  'history:redone': (data: { userId: string; operation: WsHistoryOperation | null; version: number; timestamp: number }) => void;
  'history:restored': (data: { userId: string; restoredToVersion: number; newVersion: number; changes: { nodesAdded: number; nodesRemoved: number; nodesModified: number; edgesAdded: number; edgesRemoved: number }; timestamp: number }) => void;
}

/**
 * Color palette for participants
 */
export const PARTICIPANT_COLORS = [
  '#ef4444', // red
  '#f97316', // orange
  '#eab308', // yellow
  '#22c55e', // green
  '#06b6d4', // cyan
  '#3b82f6', // blue
  '#8b5cf6', // violet
  '#d946ef', // fuchsia
  '#ec4899', // pink
  '#f43f5e', // rose
] as const;

/**
 * Get a consistent color for a user ID
 */
export function getParticipantColor(userId: string): string {
  let hash = 0;
  for (let i = 0; i < userId.length; i++) {
    const char = userId.charCodeAt(i);
    hash = ((hash << 5) - hash) + char;
    hash = hash & hash;
  }
  const color = PARTICIPANT_COLORS[Math.abs(hash) % PARTICIPANT_COLORS.length];
  return color ?? PARTICIPANT_COLORS[0];
}
