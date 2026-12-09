/**
 * NodeEditingBadge Component — Phase 3-A
 * 노드 편집 잠금 배지: "OO 편집 중"
 * 모바일에서도 표시 (모바일에서 커서는 숨기지만 배지는 유지)
 */

import { memo, useMemo } from 'react';
import { Pencil } from 'lucide-react';

import { useNodeEditingUserId } from '@/hooks/mvvm/useCollaborationVM';
import { useCollaborationPresenceVM } from '@/hooks/mvvm/useCollaborationPresenceVM';

export interface NodeEditingBadgeProps {
  nodeId: string;
}

/**
 * Phase 3-A: 다른 팀원이 편집 중인 노드에 배지 표시
 * 본인 편집 시 미표시
 */
export const NodeEditingBadge = memo(function NodeEditingBadge({ nodeId }: NodeEditingBadgeProps) {
  const editingUserId = useNodeEditingUserId(nodeId);
  const { participantsMap, currentUser } = useCollaborationPresenceVM();

  const editor = editingUserId ? participantsMap.get(editingUserId) : undefined;
  const color = editor?.color ?? '#6366f1';

  // useMemo는 early return 전에 호출되어야 React Hooks 규칙 충족.
  const badgeStyle = useMemo<React.CSSProperties>(() => ({ backgroundColor: color }), [color]);

  // 본인이 편집 중이면 미표시
  if (!editingUserId || editingUserId === currentUser?.id) return null;

  const name = editor?.name ?? '팀원';

  return (
    <div
      className="pointer-events-none absolute -top-7 left-0 z-10 flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-medium text-white shadow-md"
      style={badgeStyle}
      aria-label={`${name} 편집 중`}
    >
      <Pencil className="h-3 w-3 shrink-0" aria-hidden="true" />
      <span className="max-w-[80px] truncate">{name} 편집 중</span>
    </div>
  );
});

export default NodeEditingBadge;
