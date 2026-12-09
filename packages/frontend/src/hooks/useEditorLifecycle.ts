import { useEffect, useRef } from 'react';
import { useHistoryStore } from '@/store/historyStore';
import { useCollaborationStore } from '@/store/collaborationStore';
import { useAIStore } from '@/store/aiStore';

interface UseEditorLifecycleOptions {
  disconnectWs?: () => void;
  cancelSave?: () => void;
}

/**
 * REFACTOR-EDITOR-002: Editor 생명주기 정리 훅 (BUG-SAFARI-FREEZE 대응)
 *
 * beforeunload 시점에 WS disconnect + 자동저장 타이머를 명시적으로 정리.
 * Safari는 페이지를 숨기거나 슬립 상태에 들어갈 때 beforeunload를 발생시키는 경우가 있으며,
 * 이 시점에 WS와 타이머를 정리하지 않으면 복귀 후 재연결 루프가 쌓인다.
 *
 * Ref 패턴 사용 이유: useEffect cleanup과 별도로 항상 최신 함수를 참조하기 위함.
 * dependency array에 넣으면 WS 재초기화 시마다 핸들러가 재등록되는 문제 발생.
 *
 * #342: useEffect cleanup also resets editor-specific stores (history, collaboration, ai)
 * to prevent state cross-pollution when navigating between canvases.
 */
export function useEditorLifecycle({ disconnectWs, cancelSave }: UseEditorLifecycleOptions): void {
  const disconnectWsRef = useRef(disconnectWs);
  disconnectWsRef.current = disconnectWs;

  const cancelSaveRef = useRef(cancelSave);
  cancelSaveRef.current = cancelSave;

  useEffect(() => {
    const handleBeforeUnload = () => {
      // WS 연결 명시적 해제 — isDestroyedRef를 true로 설정해 재연결 루프 차단
      disconnectWsRef.current?.();
      // 진행 중인 자동 저장 debounce/backoff 타이머 정리
      cancelSaveRef.current?.();
    };

    window.addEventListener('beforeunload', handleBeforeUnload);

    return () => {
      window.removeEventListener('beforeunload', handleBeforeUnload);
      // #342: Reset editor-scoped stores on navigation to prevent state cross-pollution
      disconnectWsRef.current?.();
      cancelSaveRef.current?.();
      useHistoryStore.getState().reset();
      useCollaborationStore.getState().reset();
      useAIStore.getState().reset();
    };
    // disconnectWsRef / cancelSaveRef 는 ref이므로 dependency에서 제외 (항상 최신 값 참조)
     
  }, []);
}
