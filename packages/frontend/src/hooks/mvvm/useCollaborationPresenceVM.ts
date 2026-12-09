/**
 * Collaboration Presence ViewModel
 *
 * 5개 컴포넌트가 공유하던 패턴(useCollaborationStore + useAuthStore)을 흡수.
 * 각 컴포넌트는 필요한 필드만 골라 쓴다.
 *
 *   const { otherParticipants, participantsMap } = useCollaborationPresenceVM();
 *   const { cursors, currentUser, participantsMap } = useCollaborationPresenceVM();
 */
import { useMemo } from 'react';

import { useCollaborationStore } from '@/store/collaborationStore';
import { useAuthStore } from '@/store/authStore';
import type { Participant, CursorPosition, Selection } from '@/types/collaboration';
import type { User } from '@/types/auth';

export interface UseCollaborationPresenceVMResult {
  currentUser: User | null;
  participants: Participant[];
  /** currentUser를 제외한 다른 참가자 */
  otherParticipants: Participant[];
  /** id → participant 빠른 조회 맵 */
  participantsMap: Map<string, Participant>;
  cursors: Map<string, CursorPosition>;
  selections: Map<string, Selection>;
}

export function useCollaborationPresenceVM(): UseCollaborationPresenceVMResult {
  const cursors = useCollaborationStore((state) => state.cursors);
  const selections = useCollaborationStore((state) => state.selections);
  const participants = useCollaborationStore((state) => state.participants);
  const currentUser = useAuthStore((state) => state.user);

  const participantsMap = useMemo(
    () => new Map(participants.map((p) => [p.id, p])),
    [participants],
  );

  const otherParticipants = useMemo(
    () => participants.filter((p) => p.id !== currentUser?.id),
    [participants, currentUser?.id],
  );

  return {
    currentUser,
    participants,
    otherParticipants,
    participantsMap,
    cursors,
    selections,
  };
}
