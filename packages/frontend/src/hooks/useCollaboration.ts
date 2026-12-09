/**
 * useCollaboration — WebSocket 연결, 커서 추적, 선택 동기화
 *
 * Editor.tsx에서 추출 (#67). 실시간 협업 관련 로직을 캡슐화:
 * - useWebSocket 연결 관리
 * - 커서 이동 throttled 전송
 * - 선택 변경 동기화 (dedup)
 * - 참가자 클릭 (뷰포트 포커스)
 */

import { useCallback, useEffect, useRef } from 'react';
import type * as React from 'react';
import { useWebSocket } from '@/hooks/useWebSocket';
import { loggers } from '@/lib/logger';
import type { Participant } from '@/types';

const log = loggers.editor;

const CURSOR_THROTTLE_MS = 50;

interface UseCollaborationOptions {
  canvasId: string | undefined;
  selectedNodeIds: string[];
  screenToFlowPosition: (pos: { x: number; y: number }) => { x: number; y: number };
  setCenter: (x: number, y: number, options?: Record<string, unknown>) => void;
  reactFlowWrapperRef: React.RefObject<HTMLDivElement | null>;
  /** gestureHandlers.onMouseMove — ref로 전달해 deps 안정화 */
  gestureMouseMoveRef: React.RefObject<((e: React.MouseEvent) => void) | undefined>;
}

export function useCollaboration({
  canvasId,
  selectedNodeIds,
  screenToFlowPosition,
  setCenter,
  reactFlowWrapperRef,
  gestureMouseMoveRef,
}: UseCollaborationOptions) {
  // ── WebSocket connection ────────────────────────────────────────────────
  const handleWsConnect = useCallback(() => log.info('WebSocket connected'), []);
  const handleWsDisconnect = useCallback(() => log.info('WebSocket disconnected'), []);
  const handleWsReconnect = useCallback(() => log.info('WebSocket reconnecting'), []);
  const handleWsError = useCallback((error: Error) => log.error('WebSocket error:', error), []);

  const {
    isConnected: isWsConnected,
    participants,
    cursors,
    emit: emitWs,
    socket: wsSocket,
    disconnect: disconnectWs,
  } = useWebSocket({
    canvasId: canvasId || '',
    onConnect: handleWsConnect,
    onDisconnect: handleWsDisconnect,
    onReconnect: handleWsReconnect,
    onError: handleWsError,
  });

  // ── Cursor tracking (throttled) ─────────────────────────────────────────
  const lastCursorUpdate = useRef<number>(0);

  const handleMouseMove = useCallback(
    (event: React.MouseEvent) => {
      // Gesture processing (middle button pan)
      gestureMouseMoveRef.current?.(event);

      if (!isWsConnected || !canvasId) return;

      const now = Date.now();
      if (now - lastCursorUpdate.current < CURSOR_THROTTLE_MS) return;
      lastCursorUpdate.current = now;

      const bounds = reactFlowWrapperRef.current?.getBoundingClientRect();
      if (!bounds) return;

      const position = screenToFlowPosition({
        x: event.clientX,
        y: event.clientY,
      });

      emitWs('cursor:move', { canvasId, position });
    },
    [isWsConnected, canvasId, screenToFlowPosition, emitWs, reactFlowWrapperRef, gestureMouseMoveRef]
  );

  // ── Selection sync (with deduplication) ─────────────────────────────────
  const lastEmittedSelectionRef = useRef<string>('');

  useEffect(() => {
    if (!isWsConnected || !canvasId) return;

    const selectionKey = selectedNodeIds.slice().sort().join(',');
    if (selectionKey === lastEmittedSelectionRef.current) return;
    lastEmittedSelectionRef.current = selectionKey;

    emitWs('selection:change', {
      canvasId,
      nodeIds: selectedNodeIds,
      edgeIds: [],
    });
  }, [isWsConnected, canvasId, selectedNodeIds, emitWs]);

  // ── Cleanup on unmount ──────────────────────────────────────────────────
  // #343: Ensure WebSocket is disconnected when the hook unmounts so that
  // subscriptions held inside useWebSocket are fully released.
  useEffect(() => {
    return () => {
      disconnectWs();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // ── Participant click (viewport focus) ──────────────────────────────────
  const handleParticipantClick = useCallback(
    (participant: Participant) => {
      const cursor = cursors.get(participant.id);
      if (cursor) {
        setCenter(cursor.x, cursor.y, { duration: 500 });
      }
    },
    [cursors, setCenter]
  );

  return {
    isWsConnected,
    participants,
    cursors,
    emitWs,
    wsSocket,
    disconnectWs,
    handleMouseMove,
    handleParticipantClick,
  };
}
