/**
 * Cursor Overlay Component — Phase 3-A 업데이트
 * 팀원 커서 렌더링. 모바일(≤768px)에서는 커서 미표시.
 */

import { memo, useMemo } from 'react';
import { useReactFlow } from '@xyflow/react';

import { useCollaborationPresenceVM } from '@/hooks/mvvm/useCollaborationPresenceVM';
import { PresenceCursor } from './PresenceCursor';

/**
 * Cursor overlay that renders all remote cursors
 * Transforms canvas coordinates to screen coordinates
 */
export const CursorOverlay = memo(function CursorOverlay() {
  const { cursors, currentUser, participantsMap: participantMap } = useCollaborationPresenceVM();
  const reactFlowInstance = useReactFlow();

  // Get viewport once per render instead of creating a new function
  const viewport = reactFlowInstance.getViewport();

  // Filter out current user's cursor and transform to screen coordinates
  const remoteCursors = useMemo(() => {
    const entries: Array<{
      userId: string;
      userName: string;
      color: string;
      position: { x: number; y: number };
    }> = [];

    cursors.forEach((cursor, id) => {
      if (id !== currentUser?.id) {
        const participant = participantMap.get(id);
        // Transform canvas coordinates to screen coordinates
        const screenPosition = {
          x: cursor.x * viewport.zoom + viewport.x,
          y: cursor.y * viewport.zoom + viewport.y,
        };

        entries.push({
          userId: id,
          userName: cursor.userName || participant?.name || 'Unknown',
          color: cursor.color || participant?.color || '#6366f1',
          position: screenPosition,
        });
      }
    });
    return entries;
  }, [cursors, currentUser?.id, participantMap, viewport.zoom, viewport.x, viewport.y]);

  if (remoteCursors.length === 0) {
    return null;
  }

  return (
    // Phase 3-A: 모바일(≤768px)에서 커서 미표시 — hidden sm:block
    <div className="pointer-events-none absolute inset-0 z-50 hidden overflow-hidden sm:block">
      {remoteCursors.map((cursor) => (
        <PresenceCursor
          key={cursor.userId}
          userId={cursor.userId}
          userName={cursor.userName}
          color={cursor.color}
          position={cursor.position}
          isTyping={false}
        />
      ))}
    </div>
  );
});

export default CursorOverlay;
