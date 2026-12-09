/**
 * Canvas WebSocket Event DTOs
 *
 * Defines all event payloads for real-time canvas synchronization.
 * These DTOs are used for both client-to-server and server-to-client communication.
 */

import { CanvasNode, CanvasEdge, CanvasViewport } from '../../entities/canvas.entity';

// ============================================================================
// Operation Types
// ============================================================================

/**
 * Types of canvas operations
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
 * Base operation interface
 */
export interface Operation {
  /** Unique operation ID (UUID) */
  id: string;
  /** Type of operation */
  type: OperationType;
  /** Target element ID (node or edge) */
  target: string;
  /** Operation data payload */
  data: unknown;
  /** Client-side timestamp */
  timestamp: number;
}

/**
 * Result of applying an operation
 */
export interface OperationResult {
  /** Whether the operation was successful */
  success: boolean;
  /** The operation (potentially transformed) */
  operation: Operation;
  /** New canvas version after applying operation */
  version: number;
  /** Error message if operation failed */
  error?: string | undefined;
  /**
   * Whether OT automatically transformed the operation to resolve a version
   * mismatch.  true means the client sent a stale version but the server
   * reconciled it — the FE should use the returned operation, not the original.
   */
  wasTransformed?: boolean | undefined;
  /**
   * The server-side operation that conflicted with the incoming one.
   * Populated when the operation was discarded due to an OT conflict so the
   * gateway can build a proper operation:conflict payload for the FE.
   */
  conflictingOperation?: Operation | undefined;
}

// ============================================================================
// Client -> Server Payloads
// ============================================================================

/**
 * Payload for joining a canvas room
 */
export interface JoinCanvasPayload {
  supportsCanvasDelta?: boolean;
  /** Canvas ID to join */
  canvasId: string;
  /** Client's last known version (for reconnection sync) */
  clientVersion?: number;
}

/**
 * Payload for leaving a canvas room
 */
export interface LeaveCanvasPayload {
  /** Canvas ID to leave */
  canvasId: string;
}

/**
 * Base operation payload
 */
export interface OperationPayload {
  /** Canvas ID */
  canvasId: string;
  /** The operation to apply */
  operation: Operation;
  /** Client ID for deduplication */
  clientId: string;
  /** Client's current version */
  version: number;
  /**
   * Idempotency nonce for network-retry deduplication.
   * If present, the server will ignore a duplicate operation
   * with the same nonce within a 60-second window.
   * Optional — omitting it keeps backwards compatibility.
   */
  nonce?: string;
}

/**
 * Payload for creating a node
 */
export interface CreateNodePayload {
  /** Canvas ID */
  canvasId: string;
  /** Node data to create */
  node: CanvasNode;
  /** Client ID for deduplication */
  clientId: string;
}

/**
 * Payload for updating a node
 */
export interface UpdateNodePayload {
  /** Canvas ID */
  canvasId: string;
  /** Node ID to update */
  nodeId: string;
  /** Partial node data to update */
  changes: Partial<CanvasNode>;
  /** Client ID for deduplication */
  clientId: string;
}

/**
 * Payload for deleting a node
 */
export interface DeleteNodePayload {
  /** Canvas ID */
  canvasId: string;
  /** Node ID to delete */
  nodeId: string;
  /** Client ID for deduplication */
  clientId: string;
}

/**
 * Payload for moving a node
 */
export interface MoveNodePayload {
  /** Canvas ID */
  canvasId: string;
  /** Node ID to move */
  nodeId: string;
  /** New x position */
  x: number;
  /** New y position */
  y: number;
  /** Client ID for deduplication */
  clientId: string;
}

/**
 * Payload for creating an edge
 */
export interface CreateEdgePayload {
  /** Canvas ID */
  canvasId: string;
  /** Edge data to create */
  edge: CanvasEdge;
  /** Client ID for deduplication */
  clientId: string;
}

/**
 * Payload for updating an edge
 */
export interface UpdateEdgePayload {
  /** Canvas ID */
  canvasId: string;
  /** Edge ID to update */
  edgeId: string;
  /** Partial edge data to update */
  changes: Partial<CanvasEdge>;
  /** Client ID for deduplication */
  clientId: string;
}

/**
 * Payload for deleting an edge
 */
export interface DeleteEdgePayload {
  /** Canvas ID */
  canvasId: string;
  /** Edge ID to delete */
  edgeId: string;
  /** Client ID for deduplication */
  clientId: string;
}

/**
 * Payload for cursor movement
 */
export interface CursorPayload {
  /** Canvas ID */
  canvasId: string;
  /** Cursor position */
  position: {
    x: number;
    y: number;
  };
  /** Optional viewport information */
  viewport?: {
    x: number;
    y: number;
    zoom: number;
  };
}

/**
 * Payload for selection change
 */
export interface SelectionPayload {
  /** Canvas ID */
  canvasId: string;
  /** Selected node IDs */
  selectedNodes: string[];
  /** Selected edge IDs */
  selectedEdges: string[];
}

/**
 * Payload for viewport change
 */
export interface ViewportPayload {
  /** Canvas ID */
  canvasId: string;
  /** Viewport state */
  viewport: CanvasViewport;
}

// ============================================================================
// Server -> Client Events
// ============================================================================

/**
 * Base canvas event from server
 */
export interface CanvasEvent {
  /** Event type */
  type: string;
  /** User ID who triggered the event */
  userId: string;
  /** User name for display */
  userName: string;
  /** Event data */
  data: unknown;
  /** Server timestamp */
  timestamp: number;
  /** Canvas version after event */
  version: number;
}

/**
 * User joined event
 */
export interface UserJoinedEvent {
  /** User ID */
  userId: string;
  /** User name */
  userName: string;
  /** User avatar URL */
  userAvatar: string | null;
  /** Join timestamp */
  timestamp: number;
}

/**
 * User left event
 */
export interface UserLeftEvent {
  /** User ID */
  userId: string;
  /** Leave timestamp */
  timestamp: number;
}

/**
 * Participant information
 */
export interface Participant {
  /** User ID */
  userId: string;
  /** Socket ID */
  socketId: string;
  /** User name */
  userName: string;
  /** User avatar URL */
  userAvatar: string | null;
  /** Join timestamp */
  joinedAt: number;
  /** Last cursor position */
  cursor?:
    | {
        x: number;
        y: number;
      }
    | undefined;
  /** Current selection */
  selection?:
    | {
        nodes: string[];
        edges: string[];
      }
    | undefined;
}

/**
 * Canvas state for initial sync
 */
export interface CanvasState {
  /** Canvas ID */
  canvasId: string;
  /** Canvas name */
  name: string;
  /** Current nodes */
  nodes: CanvasNode[];
  /** Current edges */
  edges: CanvasEdge[];
  /** Current viewport */
  viewport: CanvasViewport;
  /** Current version */
  version: number;
  /** Last updated timestamp */
  updatedAt: number;
}

/**
 * Sync result for reconnection
 */
export interface SyncResult {
  /** Whether full state is needed (too many operations missed) */
  needsFullState: boolean;
  /** Operations since client's version (if not needing full state) */
  operations?: Operation[];
  /** Full canvas state (if needing full state) */
  state?: CanvasState;
  /** Current server version */
  currentVersion: number;
}

/**
 * Join canvas response
 */
export interface JoinCanvasResponse {
  /** Whether join was successful */
  success: boolean;
  /** Error message if join failed */
  error?: string;
  /** Canvas state */
  state?: CanvasState;
  /** Current participants */
  participants?: Participant[];
  /** Sync result if reconnecting */
  syncResult?: SyncResult;
}

/**
 * Cursor position update
 */
export interface CursorUpdate {
  /** User ID */
  userId: string;
  /** User name */
  userName: string;
  /** User avatar */
  userAvatar: string | null;
  /** Cursor position */
  position: {
    x: number;
    y: number;
  };
  /** Timestamp */
  timestamp: number;
}

/**
 * Selection update
 */
export interface SelectionUpdate {
  /** User ID */
  userId: string;
  /** Selected node IDs */
  selectedNodes: string[];
  /** Selected edge IDs */
  selectedEdges: string[];
  /** Timestamp */
  timestamp: number;
}

// ============================================================================
// History Event Payloads
// ============================================================================

/**
 * Payload for history undo request
 */
export interface HistoryUndoPayload {
  /** Canvas ID */
  canvasId: string;
}

/**
 * Payload for history redo request
 */
export interface HistoryRedoPayload {
  /** Canvas ID */
  canvasId: string;
}

/**
 * Payload for history restore request
 */
export interface HistoryRestorePayload {
  /** Canvas ID */
  canvasId: string;
  /** Version to restore to */
  version: number;
}

/**
 * Response event for undo operation
 */
export interface HistoryUndoneEvent {
  /** User ID who performed the undo */
  userId: string;
  /** The operation that was undone */
  operation: {
    id: string;
    type: string;
    target: string;
  } | null;
  /** New canvas version */
  version: number;
  /** Timestamp */
  timestamp: number;
}

/**
 * Response event for redo operation
 */
export interface HistoryRedoneEvent {
  /** User ID who performed the redo */
  userId: string;
  /** The operation that was redone */
  operation: {
    id: string;
    type: string;
    target: string;
  } | null;
  /** New canvas version */
  version: number;
  /** Timestamp */
  timestamp: number;
}

/**
 * Response event for restore operation
 */
export interface HistoryRestoredEvent {
  /** User ID who performed the restore */
  userId: string;
  /** The version that was restored to */
  restoredToVersion: number;
  /** New canvas version after restore */
  newVersion: number;
  /** Changes summary */
  changes: {
    nodesAdded: number;
    nodesRemoved: number;
    nodesModified: number;
    edgesAdded: number;
    edgesRemoved: number;
  };
  /** Timestamp */
  timestamp: number;
}

// ============================================================================
// WebSocket Event Names
// ============================================================================

/**
 * Client -> Server event names
 * Aligned with frontend ClientToServerEvents interface
 */
export const ClientEvents = {
  JOIN_CANVAS: 'canvas:join',
  LEAVE_CANVAS: 'canvas:leave',
  NODE_CREATE: 'node:create',
  NODE_UPDATE: 'node:update',
  NODE_DELETE: 'node:delete',
  NODE_MOVE: 'node:move',
  EDGE_CREATE: 'edge:create',
  EDGE_UPDATE: 'edge:update',
  EDGE_DELETE: 'edge:delete',
  CURSOR_MOVE: 'cursor:move',
  SELECTION_CHANGE: 'selection:change',
  VIEWPORT_CHANGE: 'viewport:change',
  OPERATION_APPLY: 'operation:apply', // Added for OT operations
  PRESENCE_UPDATE: 'presence:update', // Added for presence
  // Phase 3-A: Presence events (new naming per spec)
  PRESENCE_CURSOR: 'presence:cursor',
  PRESENCE_EDITING: 'presence:editing',
  PRESENCE_JOIN: 'presence:join',
  PRESENCE_LEAVE: 'presence:leave',
  // History events
  HISTORY_UNDO: 'history:undo',
  HISTORY_REDO: 'history:redo',
  HISTORY_RESTORE: 'history:restore',
} as const;

/**
 * Server -> Client event names
 * Aligned with frontend ServerToClientEvents interface
 */
export const ServerEvents = {
  // Join/Leave events - aligned with frontend 'participant:*' naming
  CANVAS_JOINED: 'canvas:joined', // Added for join response
  PARTICIPANT_JOINED: 'participant:joined',
  PARTICIPANT_LEFT: 'participant:left',
  PARTICIPANTS_UPDATE: 'participants:update',

  // Canvas operation events
  NODE_CREATED: 'node:created',
  NODE_UPDATED: 'node:updated',
  NODE_DELETED: 'node:deleted',
  NODE_MOVED: 'node:moved',
  EDGE_CREATED: 'edge:created',
  EDGE_UPDATED: 'edge:updated',
  EDGE_DELETED: 'edge:deleted',
  CANVAS_UPDATED: 'canvas:updated',

  // Operation events - aligned with frontend
  OPERATION_APPLIED: 'operation:applied', // Added
  OPERATION_CONFLICT: 'operation:conflict', // Added

  // Presence events - aligned with frontend naming
  CURSOR_MOVED: 'cursor:moved',
  SELECTION_CHANGED: 'selection:changed',
  VIEWPORT_UPDATED: 'viewport:updated',
  PRESENCE_UPDATED: 'presence:updated', // Added
  // Phase 3-A: Presence broadcast events
  PRESENCE_CURSORS: 'presence:cursors', // broadcast all cursors in room
  PRESENCE_EDITING: 'presence:editing', // broadcast editing lock state

  // Sync events
  SYNC_REQUIRED: 'sync:required',
  SYNC_STATE: 'sync:state',

  // Error events
  ERROR: 'error',
  OPERATION_REJECTED: 'operation:rejected',

  // History events
  HISTORY_UNDONE: 'history:undone',
  HISTORY_REDONE: 'history:redone',
  HISTORY_RESTORED: 'history:restored',

  // Permission events — #1076 / #1077
  PERMISSION_REVOKED: 'permission:revoked',
  PERMISSION_CHANGED: 'permission:changed',

  // Meeting events
  MEETING_START_FAILED: 'meeting:start-failed',
  MEETING_STRUCTURING_STARTED: 'meeting:structuring:started',
  MEETING_STRUCTURING_SKIPPED: 'meeting:structuring:skipped',
  MEETING_STRUCTURING_FAILED: 'meeting:structuring:failed',

  // Audio ingest + STT pipeline events (Phase 2)
  MEETING_AUDIO_RECEIVED: 'audio:received',
  MEETING_STT_QUEUED: 'stt:queued',
  MEETING_STT_PROCESSING: 'stt:processing',
  MEETING_STT_EMPTY: 'stt:empty',
  MEETING_STT_FAILED: 'stt:failed',
  MEETING_TRANSCRIPT_FINAL: 'transcript:final',
} as const;
