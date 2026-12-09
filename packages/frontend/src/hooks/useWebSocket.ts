/**
 * WebSocket Hook
 * Manages WebSocket connection for real-time collaboration
 */

import { useEffect, useRef, useCallback, useMemo, useState } from 'react';
import { io, type Socket } from 'socket.io-client';
import { participantFromJoinedEvent } from './websocket/participantPayload';

import { loggers } from '@/lib/logger';
import { useAuthStore } from '@/store/authStore';
import { useCollaborationStore } from '@/store/collaborationStore';
import { useCanvasActions } from '@/store/canvasStore';
import {
  createNodeEventHandlers,
  createEdgeEventHandlers,
  createSyncEventHandlers,
  createApplyRemoteOperation,
} from './websocket';
import { getAccessToken } from '@/lib/api/client';
import { setCanvasCommitTransport, receiveCommittedCanvas, receiveCommittedCanvasDelta, blockCanvasWrites } from '@/lib/canvasPersistence';
import type {
  Participant,
  CursorPosition,
  Operation,
  ClientToServerEvents,
  ServerToClientEvents,
} from '@/types/collaboration';


/**
 * WebSocket connection options
 */
export interface UseWebSocketOptions {
  canvasId: string;
  onConnect?: () => void;
  onDisconnect?: () => void;
  onReconnect?: () => void;
  onError?: (error: Error) => void;
}

/**
 * WebSocket hook return type
 */
export interface UseWebSocketReturn {
  isConnected: boolean;
  isReconnecting: boolean;
  socket: Socket<ServerToClientEvents, ClientToServerEvents> | null;
  emit: <K extends keyof ClientToServerEvents>(
    event: K,
    data: Parameters<ClientToServerEvents[K]>[0]
  ) => boolean;
  participants: Participant[];
  cursors: Map<string, CursorPosition>;
  disconnect: () => void;
  reconnect: () => void;
}

/**
 * FE-TUNNEL-WS-001: 절대 주소(로컬 IP/VITE_WS_URL) 제거 → origin 기반 상대 경로 사용
 * - 절대 주소: HTTPS 터널에서 ws:// 직접 연결 → Mixed Content 차단
 * - origin + /canvas namespace: BE gateway는 namespace '/canvas'로 등록됨
 *   io(`${origin}/canvas`, { path: '/socket.io' }) — namespace와 path 분리 필수
 *   로컬(HTTP): ws://localhost:3000/socket.io → Vite proxy → backend:4000 (ns: /canvas)
 *   터널(HTTPS): wss://tunnel-url/socket.io → cloudflared → Vite proxy → backend:4000
 *   운영(HTTPS): wss://<target-origin>/socket.io → ingress/Kong → backend:4000
 */

/**
 * Reconnection settings
 */
const RECONNECT_CONFIG = {
  maxAttempts: 10,
  initialDelay: 1000,
  maxDelay: 30000,
  multiplier: 1.5,
};

/**
 * Calculate exponential backoff delay
 */
function getReconnectDelay(attempt: number): number {
  const delay = RECONNECT_CONFIG.initialDelay * Math.pow(RECONNECT_CONFIG.multiplier, attempt);
  return Math.min(delay, RECONNECT_CONFIG.maxDelay);
}

// 모듈 레벨 logger — 컴포넌트 외부에서 가져오는 stable reference.
// useCallback/useEffect deps에 포함할 필요 없도록 함수 밖에 배치 (#F1).
const log = loggers.websocket;

/**
 * WebSocket connection hook for real-time collaboration
 */
export function useWebSocket(options: UseWebSocketOptions): UseWebSocketReturn {
  const { canvasId, onConnect, onDisconnect, onReconnect, onError } = options;

  const socketRef = useRef<Socket<ServerToClientEvents, ClientToServerEvents> | null>(null);
  const reconnectTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  /** #1088: 등록된 리스너 이름 추적 — cleanup 시 socket.off()로 완전 제거 */
  const registeredEventsRef = useRef<Set<string>>(new Set());
  /**
   * Stable ref to applyRemoteOperation so that initializeSocket (which is
   * memoised via useCallback) can call the latest version without being in
   * the dependency array.
   */
  const applyRemoteOperationRef = useRef<(operation: Operation) => void>(() => {});
  /** Safari 슬립 복귀 시 disconnect 중복 발생 방지: 재연결 스케줄이 이미 잡혀 있는지 추적 */
  const reconnectScheduledRef = useRef(false);
  /** 컴포넌트가 언마운트/명시적 disconnect 후 재연결을 시도하지 않도록 하는 flag */
  const isDestroyedRef = useRef(false);
  const [isConnected, setIsConnected] = useState(false);
  const [isReconnecting, setIsReconnecting] = useState(false);

  // Get auth token
  const user = useAuthStore((state) => state.user);

  // Collaboration store actions
  const {
    setConnectionState,
    setParticipants,
    addParticipant,
    removeParticipant,
    updateParticipantStatus,
    updateCursor,
    removeCursor,
    updateSelection,
    removeSelection,
    setServerVersion,
    resetReconnectAttempts,
    setConnectionError,
    setActiveCanvasId,
    setNodeEditing,
    clearNodeEditing,
    setConflictResubmitHandler,
    participants,
    cursors,
    reset: resetCollaborationStore,
  } = useCollaborationStore();

  // Canvas store actions
  const { addNode, updateNode, deleteNode, addEdge, updateEdge, deleteEdge } = useCanvasActions();

  /**
   * Handle socket connection
   */
  const handleConnect = useCallback(() => {
    log.info('Connected');
    // 재연결 성공 — 스케줄 플래그 초기화
    reconnectScheduledRef.current = false;
    setIsConnected(true);
    setIsReconnecting(false);
    setConnectionState('connected');
    resetReconnectAttempts();
    setConnectionError(null);

    // Join canvas room — #1093: fromVersion으로 재연결 갭 보정 (BE가 delta 전송에 활용)
    const socket = socketRef.current;
    if (socket && canvasId) {
      const connectionId = socket.id;
      const lastVersion = useCollaborationStore.getState().serverVersion;
      (socket as Socket).emit('canvas:join', {
        canvasId,
        supportsCanvasDelta: true,
        ...(lastVersion > 0 ? { clientVersion: lastVersion } : {}),
      }, (ack: { success?: boolean; state?: unknown; error?: string }) => {
        if (socketRef.current !== socket || socket.id !== connectionId) return;
        if (ack?.success && ack.state) receiveCommittedCanvas(ack.state);
        else if (ack && !ack.success && /permission|access/i.test(ack.error ?? '')) blockCanvasWrites(canvasId);
      });
    }

    onConnect?.();
  }, [canvasId, onConnect, setConnectionState, resetReconnectAttempts, setConnectionError]);

  /**
   * Handle socket disconnection
   *
   * Safari 슬립 모드에서 disconnect 이벤트가 연속으로 여러 번 발생할 수 있다.
   * reconnectScheduledRef로 재연결 스케줄이 이미 잡혀 있으면 추가 setTimeout을 걸지 않는다.
   * isDestroyedRef로 명시적 disconnect 이후에는 재연결을 완전히 차단한다.
   */
  const handleDisconnect = useCallback(
    (reason: string) => {
      log.info('Disconnected:', reason);
      setIsConnected(false);
      setConnectionState('disconnected');

      // 명시적 해제 또는 이미 재연결 스케줄됨 → 추가 처리 불필요
      if (isDestroyedRef.current || reconnectScheduledRef.current) {
        onDisconnect?.();
        return;
      }

      // Auto-reconnect unless the client intentionally disconnected
      if (reason !== 'io client disconnect') {
        const state = useCollaborationStore.getState();

        // maxAttempts 도달 시 완전히 종료 — 타이머를 새로 걸지 않음
        if (state.reconnectAttempts >= RECONNECT_CONFIG.maxAttempts) {
          log.warn('Max reconnect attempts reached');
          setConnectionError('Unable to connect. Please check your internet connection.');
          onDisconnect?.();
          return;
        }

        // 재연결 스케줄 중복 방지 guard
        reconnectScheduledRef.current = true;
        setIsReconnecting(true);
        setConnectionState('reconnecting');
        state.incrementReconnectAttempts();

        const delay = getReconnectDelay(state.reconnectAttempts);
        log.info(`Reconnecting in ${delay}ms (attempt ${state.reconnectAttempts})`);

        // 기존 타이머가 남아있으면 먼저 제거
        if (reconnectTimeoutRef.current) {
          clearTimeout(reconnectTimeoutRef.current);
          reconnectTimeoutRef.current = null;
        }

        reconnectTimeoutRef.current = setTimeout(() => {
          reconnectTimeoutRef.current = null;
          // 타이머 만료 시점에 이미 destroyed이면 중단
          if (isDestroyedRef.current) return;

          if (socketRef.current) {
            socketRef.current.connect();
            onReconnect?.();
          }
          // 스케줄 플래그는 connect 성공 시 handleConnect에서 해제
        }, delay);
      }

      onDisconnect?.();
    },
    [onDisconnect, setConnectionState, setConnectionError, onReconnect]
  );

  /**
   * Handle connection error
   */
  const handleError = useCallback(
    (error: Error) => {
      log.error('Error:', error);
      setConnectionError(error.message);
      onError?.(error);
    },
    [onError, setConnectionError]
  );

  /**
   * Initialize socket connection
   */
  const initializeSocket = useCallback(() => {
    // #1088: 기존 소켓의 리스너를 모두 제거한 뒤 연결 해제
    if (socketRef.current) {
      socketRef.current.removeAllListeners();
      registeredEventsRef.current.clear();
      socketRef.current.disconnect();
    }

    const token = getAccessToken() ?? '';

    const socket = io(`${window.location.origin}/canvas`, {
      path: '/socket.io',
      transports: ['websocket', 'polling'],
      auth: {
        token,
        userId: user?.id,
        userName: user?.name,
      },
      autoConnect: true,
      reconnection: false, // We handle reconnection manually
    });

    socketRef.current = socket;
    setCanvasCommitTransport(async (id, payload) => {
      const active = socketRef.current as Socket | null;
      if (!active?.connected) throw Object.assign(new Error('Socket unavailable'), { status: 0 });
      return new Promise((resolve, reject) => {
        active.timeout(8000).emit('canvas:commit', { canvasId: id, ...payload },
          (error: Error | null, ack: { success?: boolean; canvas?: unknown; status?: number; error?: string }) => {
            if (error) reject(Object.assign(new Error('Socket acknowledgement timed out'), { status: 0 }));
            else if (ack?.success && ack.canvas) resolve(ack.canvas);
            else reject(Object.assign(new Error(ack?.error ?? 'Save rejected'), { status: ack?.status ?? 500 }));
          });
      });
    });
    registeredEventsRef.current.clear();
    setActiveCanvasId(canvasId);

    /** #1088: 중복 등록 방지 — 이미 등록된 이벤트는 off 후 재등록 */
    const safeOn = <E extends string>(event: E, handler: (...args: unknown[]) => void) => {
      if (registeredEventsRef.current.has(event)) socket.off(event as Parameters<typeof socket.off>[0]);
      socket.on(event as Parameters<typeof socket.on>[0], handler);
      registeredEventsRef.current.add(event);
    };

    // Connection events
    safeOn('connect', handleConnect);
    safeOn('disconnect', handleDisconnect as (...args: unknown[]) => void);
    safeOn('connect_error', handleError as (...args: unknown[]) => void);

    // Canvas events
    safeOn('canvas:committed', (payload: unknown) => {
      const data = payload as { canvas?: unknown };
      if (data.canvas) receiveCommittedCanvas(data.canvas);
    });
    safeOn('canvas:delta', (payload: unknown) => {
      const data = payload as { delta?: unknown } | null;
      if (data?.delta) void receiveCommittedCanvasDelta(data.delta).catch(error => log.warn('Canvas delta recovery failed:', error));
    });
    safeOn('permission:revoked', () => { blockCanvasWrites(canvasId); });
    safeOn('canvas:joined', (data: unknown) => {
      const d = data as Parameters<ServerToClientEvents['canvas:joined']>[0];
      log.debug('Canvas joined:', d);
      setParticipants(d.participants);
      setServerVersion(d.version);
    });

    safeOn('participant:joined', (data: unknown) => {
      const participant = participantFromJoinedEvent(data);
      if (!participant) { log.warn('Ignoring invalid participant joined event'); return; }
      addParticipant(participant);
    });

    safeOn('participant:left', (data: unknown) => {
      const d = data as Parameters<ServerToClientEvents['participant:left']>[0];
      log.debug('Participant left:', d.userId);
      removeParticipant(d.userId);
      removeCursor(d.userId);
      removeSelection(d.userId);
    });

    // Cursor events
    safeOn('cursor:moved', (data: unknown) => {
      const d = data as Parameters<ServerToClientEvents['cursor:moved']>[0];
      updateCursor(d.userId, d.position);
    });

    // Selection events
    safeOn('selection:changed', (data: unknown) => {
      const d = data as Parameters<ServerToClientEvents['selection:changed']>[0];
      updateSelection(d.userId, d.selection);
    });

    // Presence events
    safeOn('presence:updated', (data: unknown) => {
      const d = data as Parameters<ServerToClientEvents['presence:updated']>[0];
      updateParticipantStatus(d.userId, d.status);
    });

    // Phase 3-A: Node editing presence
    safeOn('node:editing:start', (data: unknown) => {
      const d = data as { nodeId: string; userId: string };
      setNodeEditing(d.nodeId, d.userId);
    });
    safeOn('node:editing:end', (data: unknown) => {
      const d = data as { nodeId: string };
      clearNodeEditing(d.nodeId);
    });

    // Node operation events (broadcast to all room members including sender)
    // The sender already applied these via operation:applied — skip to avoid duplicate.
    const nodeHandlers = createNodeEventHandlers({ userId: user?.id });
    safeOn('node:created', nodeHandlers.handleNodeCreated as (...args: unknown[]) => void);
    safeOn('node:updated', nodeHandlers.handleNodeUpdated as (...args: unknown[]) => void);
    safeOn('node:deleted', nodeHandlers.handleNodeDeleted as (...args: unknown[]) => void);
    safeOn('node:moved', nodeHandlers.handleNodeMoved as (...args: unknown[]) => void);

    // Edge operation events (broadcast to all room members including sender)
    const edgeHandlers = createEdgeEventHandlers({ userId: user?.id });
    safeOn('edge:created', edgeHandlers.handleEdgeCreated as (...args: unknown[]) => void);
    safeOn('edge:updated', edgeHandlers.handleEdgeUpdated as (...args: unknown[]) => void);
    safeOn('edge:deleted', edgeHandlers.handleEdgeDeleted as (...args: unknown[]) => void);

    // Sync / canvas / history / error events — must be created before operation events
    // so the handlers are available when socket.on() is called.
    const syncHandlers = createSyncEventHandlers({
      canvasId,
      userId: user?.id,
      socketRef,
      applyRemoteOperationRef,
    });
    safeOn('operation:applied', syncHandlers.handleOperationApplied as (...args: unknown[]) => void);
    safeOn('operation:conflict', syncHandlers.handleOperationConflict as (...args: unknown[]) => void);
    safeOn('operation:rejected', syncHandlers.handleOperationRejected as (...args: unknown[]) => void);
    safeOn('sync:state', syncHandlers.handleSyncState as (...args: unknown[]) => void);
    safeOn('sync:required', syncHandlers.handleSyncRequired as (...args: unknown[]) => void);
    safeOn('canvas:updated', syncHandlers.handleCanvasUpdated as (...args: unknown[]) => void);
    safeOn('participants:update', syncHandlers.handleParticipantsUpdate as (...args: unknown[]) => void);
    safeOn('history:undone', syncHandlers.handleHistoryUndone as (...args: unknown[]) => void);
    safeOn('history:redone', syncHandlers.handleHistoryRedone as (...args: unknown[]) => void);
    safeOn('history:restored', syncHandlers.handleHistoryRestored as (...args: unknown[]) => void);
    safeOn('error', syncHandlers.handleServerError as (...args: unknown[]) => void);

    return socket;
  }, [
    canvasId,
    user,
    handleConnect,
    handleDisconnect,
    handleError,
    setParticipants,
    addParticipant,
    removeParticipant,
    updateParticipantStatus,
    updateCursor,
    removeCursor,
    updateSelection,
    removeSelection,
    setServerVersion,
    setActiveCanvasId,
    // #387: node editing presence handlers were missing from deps (stale closure)
    setNodeEditing,
    clearNodeEditing,
  ]);

  /**
   * Apply remote operation to canvas store
   * Delegated to websocket/applyRemoteOperation.ts
   * #F1: useMemo로 변환 — useCallback에 외부 factory의 반환값을 직접 넘기면 deps 추론 불가.
   */
  const applyRemoteOperation = useMemo(
    () => createApplyRemoteOperation({ addNode, updateNode, deleteNode, addEdge, updateEdge, deleteEdge }),
    [addNode, updateNode, deleteNode, addEdge, updateEdge, deleteEdge],
  );

  // Keep the ref in sync so initializeSocket can always call the latest version.
  applyRemoteOperationRef.current = applyRemoteOperation;

  // Register the conflict resubmit handler in the store so ConflictDialog can
  // trigger a re-emit after the user selects a resolution.
  // This runs whenever applyRemoteOperation identity changes (store update).
  useEffect(() => {
    setConflictResubmitHandler((operation, _resolution) => {
      applyRemoteOperationRef.current(operation);
      if (socketRef.current?.connected) {
        const state = useCollaborationStore.getState();
        (socketRef.current as Socket).emit('operation:apply', {
          canvasId: state.activeCanvasId ?? '',
          operation,
          clientId: state.activeCanvasId ?? '',
          version: state.serverVersion,
        });
      }
    });
  }, [setConflictResubmitHandler]);

  /**
   * Emit event to server
   */
  const shouldTraceWebSocketEmit = () => {
    if (import.meta.env.DEV) {
      return true;
    }
    if (typeof window === 'undefined' || !window.localStorage) {
      return false;
    }
    return window.localStorage.getItem('D_SKET_STT_TRACE') === '1';
  };

  const emit = useCallback(
    <K extends keyof ClientToServerEvents>(
      event: K,
      data: Parameters<ClientToServerEvents[K]>[0]
    ): boolean => {
      const socket = socketRef.current;
      const eventName = String(event);
      const shouldTrace = shouldTraceWebSocketEmit() && (eventName === 'meeting:audio-stream' || eventName === 'meeting:join');

      if (socket?.connected) {
      if (shouldTrace && data && typeof data === 'object') {
        const payload = data as { sessionId?: string; chunkSeq?: number; audio?: string };
        const tracePayload = {
          event: eventName,
          socketId: socket.id,
          sessionId: payload.sessionId ?? null,
          chunkSeq: payload.chunkSeq,
          audioBytes: typeof payload.audio === 'string' ? payload.audio.length : undefined,
          state: socket.connected ? 'connected' : 'disconnected',
        };
        console.debug('[WS emit] allow', tracePayload);
        log.debug('[WS emit] allow', tracePayload);
      }
        // Type assertion needed due to Socket.IO's complex generic handling
        (socket as Socket).emit(event, data);
        return true;
      }
      if (shouldTrace) {
        const tracePayload = {
          event: eventName,
          socketId: socket?.id ?? null,
          readyState: socket ? 'disconnected' : 'null',
        };
        console.warn('[WS emit] blocked', tracePayload);
        log.warn('[WS emit] blocked', tracePayload);
      } else {
        log.warn(`Cannot emit ${String(event)}, not connected`);
      }
      return false;
    },
    []
  );

  /**
   * Disconnect socket (명시적 해제 — 이후 재연결 시도 차단)
   */
  const disconnect = useCallback(() => {
    // 재연결 루프 완전 차단
    isDestroyedRef.current = true;
    reconnectScheduledRef.current = false;

    if (reconnectTimeoutRef.current) {
      clearTimeout(reconnectTimeoutRef.current);
      reconnectTimeoutRef.current = null;
    }

    const socket = socketRef.current;
    socketRef.current = null; // 즉시 null — 재사용 방지

    setIsConnected(false);
    setIsReconnecting(false);
    resetCollaborationStore();

    if (socket) {
      socket.emit('canvas:leave', { canvasId });
      // #1091: leave 패킷이 WS 버퍼에서 flush되도록 50ms 후 disconnect
      setTimeout(() => {
        socket.removeAllListeners();
        registeredEventsRef.current.clear();
        socket.disconnect();
      }, 50);
    }
  }, [canvasId, resetCollaborationStore]);

  /**
   * Manual reconnect (사용자가 명시적으로 재연결 요청 — destroyed 상태 해제)
   */
  const reconnect = useCallback(() => {
    isDestroyedRef.current = false;
    reconnectScheduledRef.current = false;
    resetReconnectAttempts();
    initializeSocket();
  }, [initializeSocket, resetReconnectAttempts]);

  /**
   * Initialize connection on mount
   * Note: We intentionally use refs for cleanup to avoid stale closures
   */
  useEffect(() => {
    if (!canvasId) return;

    // 새 canvasId로 초기화될 때 destroyed 플래그 리셋
    isDestroyedRef.current = false;
    reconnectScheduledRef.current = false;

    // #F1: effect 시작 시점에 ref Set을 캡처 (cleanup 시점에 안전하게 비우기 위함)
    const registeredEvents = registeredEventsRef.current;

    // Store the current initializeSocket function reference
    const socket = initializeSocket();

    // Safari sleep/wake: visibilitychange 기반 재연결
    // Safari는 슬립 복귀 시 disconnect 이벤트를 신뢰할 수 없으므로
    // visibility 변화 시 연결 상태를 확인하고 필요하면 재연결한다.
    const handleVisibilityChange = () => {
      if (
        document.visibilityState === 'visible' &&
        !isDestroyedRef.current &&
        socketRef.current &&
        !socketRef.current.connected &&
        !reconnectScheduledRef.current
      ) {
        log.info('Safari wake detected — scheduling reconnect');
        reconnectScheduledRef.current = true;
        setIsReconnecting(true);
        setConnectionState('reconnecting');

        if (reconnectTimeoutRef.current) {
          clearTimeout(reconnectTimeoutRef.current);
        }
        reconnectTimeoutRef.current = setTimeout(() => {
          reconnectTimeoutRef.current = null;
          if (!isDestroyedRef.current && socketRef.current) {
            socketRef.current.connect();
          }
        }, 1000);
      }
    };
    document.addEventListener('visibilitychange', handleVisibilityChange);

    return () => {
      document.removeEventListener('visibilitychange', handleVisibilityChange);

      // 언마운트 시 재연결 루프 완전 차단
      isDestroyedRef.current = true;
      reconnectScheduledRef.current = false;

      // Use the socket reference directly for cleanup
      if (reconnectTimeoutRef.current) {
        clearTimeout(reconnectTimeoutRef.current);
        reconnectTimeoutRef.current = null;
      }

      if (socket) {
        socket.emit('canvas:leave', { canvasId });
        // #1091: leave 패킷 flush 후 disconnect (#1088: removeAllListeners)
        // registeredEvents는 effect 시작 시점에 캡처된 Set (#F1)
        setTimeout(() => {
          socket.removeAllListeners();
          registeredEvents.clear();
          socket.disconnect();
        }, 50);
      }

      socketRef.current = null;
      setIsConnected(false);
      setIsReconnecting(false);
      resetCollaborationStore();
    };
  }, [canvasId, initializeSocket, resetCollaborationStore, setConnectionState]);

  return {
    isConnected,
    isReconnecting,
    socket: socketRef.current,
    emit,
    participants,
    cursors,
    disconnect,
    reconnect,
  };
}

export default useWebSocket;
