/**
 * EditorToolbarLayer 의 WS 연결 상태 토스트 사이드이펙트.
 *
 * 컴포넌트(View)는 이 훅 호출만으로 #1201 토스트 알림을 받음.
 * 직접 collaborationStore를 import할 필요가 없다.
 */
import { useEffect, useRef } from 'react';
import { useTranslation } from 'react-i18next';

import { useIsCollaborationConnected } from '@/store/collaborationStore';
import { toast } from '@/store/toastStore';

export function useEditorWSToast(): void {
  const { t } = useTranslation('editor');
  const isWsConnected = useIsCollaborationConnected();
  const wasConnectedRef = useRef(isWsConnected);
  const hasConnectedRef = useRef(isWsConnected);

  useEffect(() => {
    if (wasConnectedRef.current && !isWsConnected) {
      toast.warning(
        t('ws.disconnected.title', 'Realtime connection lost'),
        t(
          'ws.disconnected.message',
          'Collaboration is temporarily paused. We are trying to reconnect. Check the save status before leaving.',
        ),
      );
    } else if (!wasConnectedRef.current && isWsConnected && hasConnectedRef.current) {
      toast.success(t('ws.reconnected.title', 'Realtime connection restored'));
    }
    if (isWsConnected) hasConnectedRef.current = true;
    wasConnectedRef.current = isWsConnected;
  }, [isWsConnected, t]);
}
