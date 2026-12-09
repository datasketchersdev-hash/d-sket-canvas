/**
 * Collaboration Store
 * Manages real-time collaboration state with Zustand
 */

import { createWithEqualityFn } from 'zustand/traditional';
import { devtools, subscribeWithSelector } from 'zustand/middleware';
import { shallow } from 'zustand/shallow';

import type {
  Participant,
  CursorPosition,
  Selection,
  Operation,
  ConnectionState,
  Conflict,
} from '@/types/collaboration';

/**
 * Collaboration store state
 */
interface CollaborationState {
  // Connection
  connectionState: ConnectionState;
  isConnected: boolean;
  isReconnecting: boolean;
  connectionError: string | null;
  reconnectAttempts: number;

  // Participants
  participants: Participant[];

  // Cursors
  cursors: Map<string, CursorPosition>;

  // Selections (what others have selected)
  selections: Map<string, Selection>;

  // Pending operations (for offline support)
  pendingOperations: Operation[];

  // Version tracking
  localVersion: number;
  serverVersion: number;

  // Active canvas
  activeCanvasId: string | null;

  // Conflict handling
  pendingConflict: Conflict | null;
  /** Internal: handler set by useWebSocket for post-resolution resubmit. */
  _conflictResubmitHandler: ((operation: Operation, resolution: 'mine' | 'theirs' | 'merge') => void) | null;

  // Phase 3-A: Node editing presence (nodeId → userId)
  nodeEditing: Map<string, string>;
}

/**
 * Collaboration store actions
 */
interface CollaborationActions {
  // Connection management
  setConnectionState: (state: ConnectionState) => void;
  setConnected: (connected: boolean) => void;
  setReconnecting: (reconnecting: boolean) => void;
  setConnectionError: (error: string | null) => void;
  incrementReconnectAttempts: () => void;
  resetReconnectAttempts: () => void;

  // Participant management
  setParticipants: (participants: Participant[]) => void;
  addParticipant: (participant: Participant) => void;
  removeParticipant: (userId: string) => void;
  updateParticipantStatus: (userId: string, status: Participant['status']) => void;

  // Cursor management
  updateCursor: (userId: string, position: CursorPosition) => void;
  removeCursor: (userId: string) => void;
  clearCursors: () => void;

  // Selection management
  updateSelection: (userId: string, selection: Selection) => void;
  removeSelection: (userId: string) => void;
  clearSelections: () => void;

  // Operation management
  addPendingOperation: (operation: Operation) => void;
  removePendingOperation: (operationId: string) => void;
  clearPendingOperations: () => void;

  // Version management
  setLocalVersion: (version: number) => void;
  setServerVersion: (version: number) => void;
  incrementLocalVersion: () => void;

  // Canvas management
  setActiveCanvasId: (canvasId: string | null) => void;

  // Conflict management
  setConflict: (conflict: Conflict | null) => void;
  resolveConflict: () => void;
  /**
   * Callback set by useWebSocket to re-emit a (merged/chosen) operation
   * after conflict resolution.  Should only be called from ConflictDialog.
   */
  resolveConflictWith: (operation: Operation, resolution: 'mine' | 'theirs' | 'merge') => void;
  /**
   * Register the resubmit handler from useWebSocket.
   * Called once when the socket is initialised.
   */
  setConflictResubmitHandler: (
    handler: (operation: Operation, resolution: 'mine' | 'theirs' | 'merge') => void,
  ) => void;

  // Node editing presence (Phase 3-A)
  setNodeEditing: (nodeId: string, userId: string) => void;
  clearNodeEditing: (nodeId: string) => void;

  // Reset store
  reset: () => void;
}

/**
 * Initial state
 */
const initialState: CollaborationState = {
  connectionState: 'disconnected',
  isConnected: false,
  isReconnecting: false,
  connectionError: null,
  reconnectAttempts: 0,
  participants: [],
  cursors: new Map(),
  selections: new Map(),
  pendingOperations: [],
  localVersion: 0,
  serverVersion: 0,
  activeCanvasId: null,
  pendingConflict: null,
  _conflictResubmitHandler: null,
  nodeEditing: new Map(),
};

/**
 * Collaboration store
 */
export const useCollaborationStore = createWithEqualityFn<CollaborationState & CollaborationActions>()(
  devtools(
    subscribeWithSelector((set, get) => ({
      ...initialState,

      // Connection management
      setConnectionState: (connectionState) =>
        set(
          {
            connectionState,
            isConnected: connectionState === 'connected',
            isReconnecting: connectionState === 'reconnecting',
          },
          false,
          'setConnectionState'
        ),

      setConnected: (connected) =>
        set(
          {
            isConnected: connected,
            connectionState: connected ? 'connected' : 'disconnected',
            connectionError: connected ? null : get().connectionError,
          },
          false,
          'setConnected'
        ),

      setReconnecting: (reconnecting) =>
        set(
          {
            isReconnecting: reconnecting,
            connectionState: reconnecting ? 'reconnecting' : get().connectionState,
          },
          false,
          'setReconnecting'
        ),

      setConnectionError: (error) =>
        set({ connectionError: error }, false, 'setConnectionError'),

      incrementReconnectAttempts: () =>
        set(
          (state) => ({ reconnectAttempts: state.reconnectAttempts + 1 }),
          false,
          'incrementReconnectAttempts'
        ),

      resetReconnectAttempts: () =>
        set({ reconnectAttempts: 0 }, false, 'resetReconnectAttempts'),

      // Participant management
      setParticipants: (participants) =>
        set({ participants }, false, 'setParticipants'),

      addParticipant: (participant) =>
        set(
          (state) => {
            // Avoid duplicates
            const exists = state.participants.some((p) => p.id === participant.id);
            if (exists) {
              return {
                participants: state.participants.map((p) =>
                  p.id === participant.id ? participant : p
                ),
              };
            }
            return { participants: [...state.participants, participant] };
          },
          false,
          'addParticipant'
        ),

      removeParticipant: (userId) =>
        set(
          (state) => ({
            participants: state.participants.filter((p) => p.id !== userId),
          }),
          false,
          'removeParticipant'
        ),

      updateParticipantStatus: (userId, status) =>
        set(
          (state) => ({
            participants: state.participants.map((p) =>
              p.id === userId ? { ...p, status, lastActiveAt: new Date() } : p
            ),
          }),
          false,
          'updateParticipantStatus'
        ),

      // Cursor management
      updateCursor: (userId, position) =>
        set(
          (state) => {
            const newCursors = new Map(state.cursors);
            newCursors.set(userId, position);
            return { cursors: newCursors };
          },
          false,
          'updateCursor'
        ),

      removeCursor: (userId) =>
        set(
          (state) => {
            const newCursors = new Map(state.cursors);
            newCursors.delete(userId);
            return { cursors: newCursors };
          },
          false,
          'removeCursor'
        ),

      clearCursors: () =>
        set({ cursors: new Map() }, false, 'clearCursors'),

      // Selection management
      updateSelection: (userId, selection) =>
        set(
          (state) => {
            const newSelections = new Map(state.selections);
            newSelections.set(userId, selection);
            return { selections: newSelections };
          },
          false,
          'updateSelection'
        ),

      removeSelection: (userId) =>
        set(
          (state) => {
            const newSelections = new Map(state.selections);
            newSelections.delete(userId);
            return { selections: newSelections };
          },
          false,
          'removeSelection'
        ),

      clearSelections: () =>
        set({ selections: new Map() }, false, 'clearSelections'),

      // Operation management
      addPendingOperation: (operation) =>
        set(
          (state) => ({
            pendingOperations: [...state.pendingOperations, operation],
          }),
          false,
          'addPendingOperation'
        ),

      removePendingOperation: (operationId) =>
        set(
          (state) => ({
            pendingOperations: state.pendingOperations.filter((op) => op.id !== operationId),
          }),
          false,
          'removePendingOperation'
        ),

      clearPendingOperations: () =>
        set({ pendingOperations: [] }, false, 'clearPendingOperations'),

      // Version management
      setLocalVersion: (version) =>
        set({ localVersion: version }, false, 'setLocalVersion'),

      setServerVersion: (version) =>
        set({ serverVersion: version }, false, 'setServerVersion'),

      incrementLocalVersion: () =>
        set(
          (state) => ({ localVersion: state.localVersion + 1 }),
          false,
          'incrementLocalVersion'
        ),

      // Canvas management
      setActiveCanvasId: (canvasId) =>
        set({ activeCanvasId: canvasId }, false, 'setActiveCanvasId'),

      // Conflict management
      setConflict: (conflict) =>
        set({ pendingConflict: conflict }, false, 'setConflict'),

      resolveConflict: () =>
        set({ pendingConflict: null }, false, 'resolveConflict'),

      resolveConflictWith: (operation, resolution) => {
        const handler = get()._conflictResubmitHandler;
        if (handler) {
          handler(operation, resolution);
        }
        set({ pendingConflict: null }, false, 'resolveConflictWith');
      },

      setConflictResubmitHandler: (handler) =>
        set({ _conflictResubmitHandler: handler }, false, 'setConflictResubmitHandler'),

      // Node editing presence (Phase 3-A)
      setNodeEditing: (nodeId, userId) =>
        set(
          (state) => {
            const next = new Map(state.nodeEditing);
            next.set(nodeId, userId);
            return { nodeEditing: next };
          },
          false,
          'setNodeEditing'
        ),

      clearNodeEditing: (nodeId) =>
        set(
          (state) => {
            const next = new Map(state.nodeEditing);
            next.delete(nodeId);
            return { nodeEditing: next };
          },
          false,
          'clearNodeEditing'
        ),

      // Reset store
      // #339: Create fresh Map instances on reset to prevent shared-reference cross-pollution
      reset: () =>
        set(
          {
            ...initialState,
            cursors: new Map(),
            selections: new Map(),
            nodeEditing: new Map(),
          },
          false,
          'reset'
        ),
    })),
    { name: 'collaboration-store' }
  ),
  shallow
);

/**
 * Selector hooks for optimized re-renders
 */
export const useConnectionState = () =>
  useCollaborationStore((state) => state.connectionState);
export const useIsCollaborationConnected = () =>
  useCollaborationStore((state) => state.isConnected);
export const useIsReconnecting = () =>
  useCollaborationStore((state) => state.isReconnecting);
export const useConnectionError = () =>
  useCollaborationStore((state) => state.connectionError);
export const useParticipants = () =>
  useCollaborationStore((state) => state.participants);
export const useCursors = () =>
  useCollaborationStore((state) => state.cursors);
export const useSelections = () =>
  useCollaborationStore((state) => state.selections);
export const usePendingOperations = () =>
  useCollaborationStore((state) => state.pendingOperations);
export const useVersions = () =>
  useCollaborationStore(
    (state) => ({ local: state.localVersion, server: state.serverVersion }),
    shallow
  );
export const usePendingConflict = () =>
  useCollaborationStore((state) => state.pendingConflict);
export const useNodeEditing = () =>
  useCollaborationStore((state) => state.nodeEditing);
/** Phase 3-A: 특정 노드를 편집 중인 user ID 반환 */
export const useNodeEditingUserId = (nodeId: string) =>
  useCollaborationStore((state) => state.nodeEditing.get(nodeId) ?? null);
