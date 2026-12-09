/**
 * Sync, canvas, history, participant, and error event handlers for WebSocket.
 *
 * Covers:
 *   sync:state, sync:required
 *   operation:applied, operation:conflict, operation:rejected
 *   canvas:updated
 *   participants:update
 *   history:undone, history:redone, history:restored
 *   error
 */

import type { MutableRefObject } from 'react';
import type { Socket } from 'socket.io-client';

import { loggers } from '@/lib/logger';
import { useCanvasStore } from '@/store/canvasStore';
import { useCollaborationStore } from '@/store/collaborationStore';
import { tryAutoMerge, requiresUserInteraction } from '@/lib/conflict-resolver';
import type {
  Conflict,
  Operation,
  ClientToServerEvents,
  ServerToClientEvents,
  WsParticipant,
} from '@/types/collaboration';

const log = loggers.websocket;

export interface SyncEventHandlerDeps {
  canvasId: string;
  userId: string | undefined;
  socketRef: MutableRefObject<Socket<ServerToClientEvents, ClientToServerEvents> | null>;
  applyRemoteOperationRef: MutableRefObject<(operation: Operation) => void>;
}

/**
 * Emits canvas:join to re-sync the full canvas state from the server.
 * #1093: fromVersion 전달 — BE가 놓친 operations만 delta로 전송할 수 있도록 계약 준비.
 * Used by several event handlers that invalidate local state (history ops,
 * sync:required, operation:rejected).
 */
function rejoinCanvas(
  socketRef: SyncEventHandlerDeps['socketRef'],
  canvasId: string,
) {
  if (socketRef.current?.connected && canvasId) {
    const lastVersion = useCollaborationStore.getState().serverVersion;
    socketRef.current.emit('canvas:join', {
      canvasId,
      ...(lastVersion > 0 ? { fromVersion: lastVersion } : {}),
    });
  }
}

export function createSyncEventHandlers({
  canvasId,
  userId,
  socketRef,
  applyRemoteOperationRef,
}: SyncEventHandlerDeps) {
  // ------------------------------------------------------------------
  // sync:state
  // ------------------------------------------------------------------
  function handleSyncState(data: { version: number }) {
    log.debug('State sync received');
    useCollaborationStore.getState().setServerVersion(data.version);
    // Full state sync would go here
  }

  // ------------------------------------------------------------------
  // sync:required
  // ------------------------------------------------------------------
  function handleSyncRequired(data: { reason: string }) {
    log.info('sync:required — re-joining canvas room:', data.reason);
    rejoinCanvas(socketRef, canvasId);
  }

  // ------------------------------------------------------------------
  // operation:applied
  // ------------------------------------------------------------------
  function handleOperationApplied(data: { operation: Operation; version: number }) {
    // FE-CANVAS-CRASH-001: Three-condition guard prevents race conditions
    // with concurrent Playwright workers / multi-tab access:
    //   1. canvasId null  — WS connected before getCanvas() API returns
    //   2. canvasId mismatch — stale previous-canvas id still in store (cross-navigation)
    //   3. isLoading true  — setCanvas() not yet called; applying ops to pre-load
    //                        state would create orphaned edges whose nodes don't
    //                        exist yet, causing ReactFlow to crash on sourceNode.id
    const storeState = useCanvasStore.getState();
    if (!storeState.canvasId || storeState.canvasId !== canvasId || storeState.isLoading) {
      log.warn('Dropping operation:applied — canvas not ready', {
        storeCanvasId: storeState.canvasId,
        hookCanvasId: canvasId,
        isLoading: storeState.isLoading,
      });
      return;
    }

    log.debug('Operation applied:', data.operation);
    useCollaborationStore.getState().setServerVersion(data.version);

    // #387: use ref to avoid stale closure — applyRemoteOperation identity changes each render
    applyRemoteOperationRef.current(data.operation);
  }

  // ------------------------------------------------------------------
  // operation:conflict
  // ------------------------------------------------------------------
  function handleOperationConflict(data: { conflict: Conflict }) {
    log.warn('Conflict detected:', data.conflict);

    // Normalise the conflict object.
    // The server emits `localOperation` + `remoteOperation` (new shape) AND
    // also `clientOperation` (legacy fallback).  Ensure both fields are
    // always present so conflict-resolver and ConflictDialog can rely on them.
    const rawConflict = data.conflict as unknown as Record<string, unknown>;
    const normalised: Conflict = {
      ...(data.conflict as Conflict),
      localOperation:
        ((rawConflict.localOperation as Operation) ??
          (rawConflict.clientOperation as Operation)),
      remoteOperation:
        ((rawConflict.remoteOperation as Operation) ??
          (rawConflict.clientOperation as Operation)),
    };

    if (!normalised.localOperation || !normalised.remoteOperation) {
      // Malformed payload — reject silently to avoid crashing the dialog.
      log.error('[conflict] Received malformed conflict payload, discarding', data.conflict);
      return;
    }

    // Attempt automatic resolution before surfacing a dialog.
    if (!requiresUserInteraction(normalised)) {
      const autoResult = tryAutoMerge(normalised);
      if (autoResult.merged) {
        log.info(
          '[conflict] auto-merged conflict, re-applying operation:',
          autoResult.operation.id,
        );
        applyRemoteOperationRef.current(autoResult.operation);
        if (socketRef.current?.connected) {
          const collaborationState = useCollaborationStore.getState();
          (socketRef.current as Socket).emit('operation:apply', {
            canvasId: collaborationState.activeCanvasId ?? '',
            operation: autoResult.operation,
            clientId: collaborationState.activeCanvasId ?? '',
            version: collaborationState.serverVersion,
          });
        }
        return;
      }
    }

    // Could not auto-merge — surface the conflict dialog.
    useCollaborationStore.getState().setConflict(normalised);
  }

  // ------------------------------------------------------------------
  // operation:rejected
  // ------------------------------------------------------------------
  function handleOperationRejected(data: { operationId: string; reason: string }) {
    log.warn('operation:rejected — re-syncing:', data.operationId, data.reason);
    rejoinCanvas(socketRef, canvasId);
  }

  // ------------------------------------------------------------------
  // canvas:updated
  // ------------------------------------------------------------------
  function handleCanvasUpdated(data: {
    userId: string;
    version: number;
    name?: string;
  }) {
    if (data.userId === userId) return;
    log.debug('canvas:updated from', data.userId);
    useCollaborationStore.getState().setServerVersion(data.version);
    if (data.name !== undefined) {
      useCanvasStore.getState().setCanvasName(data.name);
    }
  }

  // ------------------------------------------------------------------
  // participants:update
  // ------------------------------------------------------------------
  function handleParticipantsUpdate(data: { participants: WsParticipant[] }) {
    log.debug('participants:update', data.participants.length);
    // Map BE WsParticipant shape → FE Participant shape
    const mapped = data.participants.map((p: WsParticipant) => ({
      id: p.userId,
      name: p.userName,
      email: '',
      avatarUrl: p.userAvatar ?? undefined,
      color: '',
      joinedAt: new Date(p.joinedAt),
      isOnline: true,
      lastActiveAt: new Date(p.joinedAt),
    }));
    useCollaborationStore.getState().setParticipants(mapped);
  }

  // ------------------------------------------------------------------
  // history:undone
  // ------------------------------------------------------------------
  function handleHistoryUndone(data: { userId: string; version: number }) {
    log.info('history:undone by', data.userId, 'version:', data.version);
    useCollaborationStore.getState().setServerVersion(data.version);
    rejoinCanvas(socketRef, canvasId);
  }

  // ------------------------------------------------------------------
  // history:redone
  // ------------------------------------------------------------------
  function handleHistoryRedone(data: { userId: string; version: number }) {
    log.info('history:redone by', data.userId, 'version:', data.version);
    useCollaborationStore.getState().setServerVersion(data.version);
    rejoinCanvas(socketRef, canvasId);
  }

  // ------------------------------------------------------------------
  // history:restored
  // ------------------------------------------------------------------
  function handleHistoryRestored(data: {
    userId: string;
    restoredToVersion: number;
    newVersion: number;
  }) {
    log.info('history:restored by', data.userId, 'to version:', data.restoredToVersion);
    useCollaborationStore.getState().setServerVersion(data.newVersion);
    rejoinCanvas(socketRef, canvasId);
  }

  // ------------------------------------------------------------------
  // error
  // ------------------------------------------------------------------
  function handleServerError(data: { message: string }) {
    log.error('Server error:', data);
    useCollaborationStore.getState().setConnectionError(data.message);
  }

  return {
    handleSyncState,
    handleSyncRequired,
    handleOperationApplied,
    handleOperationConflict,
    handleOperationRejected,
    handleCanvasUpdated,
    handleParticipantsUpdate,
    handleHistoryUndone,
    handleHistoryRedone,
    handleHistoryRestored,
    handleServerError,
  };
}
