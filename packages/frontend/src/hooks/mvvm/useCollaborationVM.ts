import { useCollaborationStore, useNodeEditingUserId } from '@/store/collaborationStore';

/**
 * useCollaborationVM — collaborationStore wrapper (Plan-10 Phase 3 / GitLab #1308 Phase-2).
 *
 * 컴포넌트(View)는 store를 직접 import하지 않고 본 훅을 통해 atomic state + actions에 접근.
 * - ConnectionStatus: connectionState/error/reconnectAttempts/pendingOperations 사용
 * - ConflictDialog: pendingConflict + resolveConflict/resolveConflictWith 사용
 *
 * 노드 단위 편집 사용자 ID 조회는 useNodeEditingUserId 그대로 re-export
 * (useNodeEditingUserId(nodeId) 형태로 인자 받기 때문에 wrapper 안에 함수 노출).
 */
export function useCollaborationVM() {
  const connectionState = useCollaborationStore((s) => s.connectionState);
  const isConnected = useCollaborationStore((s) => s.isConnected);
  const isReconnecting = useCollaborationStore((s) => s.isReconnecting);
  const connectionError = useCollaborationStore((s) => s.connectionError);
  const reconnectAttempts = useCollaborationStore((s) => s.reconnectAttempts);
  const participants = useCollaborationStore((s) => s.participants);
  const cursors = useCollaborationStore((s) => s.cursors);
  const selections = useCollaborationStore((s) => s.selections);
  const pendingOperations = useCollaborationStore((s) => s.pendingOperations);
  const pendingConflict = useCollaborationStore((s) => s.pendingConflict);

  const resolveConflict = useCollaborationStore((s) => s.resolveConflict);
  const resolveConflictWith = useCollaborationStore((s) => s.resolveConflictWith);

  return {
    connectionState,
    isConnected,
    isReconnecting,
    connectionError,
    reconnectAttempts,
    participants,
    cursors,
    selections,
    pendingOperations,
    pendingConflict,
    resolveConflict,
    resolveConflictWith,
  };
}

export { useNodeEditingUserId };
