/**
 * useEditorAutoSave — Auto-save 도메인 훅 (#1016)
 *
 * - useAutoSave 지연 및 게스트/서버 저장 경로 설정
 * - useEditorLifecycle (beforeunload WS 정리 + save 취소)
 * - autoSaveBlocked 상태 (429 반복 시 배너 표시)
 */

import { useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { useAutoSave } from '@/hooks/useAutoSave';
import { useEditorLifecycle } from '@/hooks/useEditorLifecycle';
import { useCanvasStore } from '@/store/canvasStore';
import { saveVersionedCanvas } from '@/lib/canvasPersistence';
import { queryKeys } from '@/lib/queryKeys';
import { loggers } from '@/lib/logger';
import { isGuestCanvasId } from '@/lib/guestCanvas';
import { saveGuestCanvas } from '@/lib/guestCanvasStore';

const log = loggers.editor;

interface UseEditorAutoSaveOptions {
  canvasId: string | undefined;
  isGuestMode?: boolean;
  /** disconnectWs from useEditorCollaboration — passed to useEditorLifecycle */
  disconnectWs: (() => void) | undefined;
}

export function useEditorAutoSave({ canvasId, isGuestMode = false, disconnectWs }: UseEditorAutoSaveOptions) {
  // #833: 자동 저장 영구 비활성화 시 사용자에게 알림
  const [autoSaveBlocked, setAutoSaveBlocked] = useState(false);
  const queryClient = useQueryClient();

  const { saveNow, cancelSave } = useAutoSave({
    delay: isGuestMode ? 500 : 3000,
    manageSavedState: !isGuestMode,
    enabled: !!canvasId,
    onSave: async () => {
      if (!canvasId) return;
      const state = useCanvasStore.getState();
      if (isGuestMode || isGuestCanvasId(canvasId)) {
        await saveGuestCanvas({
          id: 'guest',
          name: state.canvasName,
          nodes: state.nodes,
          edges: state.edges,
          viewport: state.viewport,
          settings: state.settings,
        });
        return;
      }
      await saveVersionedCanvas(canvasId);
      queryClient.invalidateQueries({ queryKey: queryKeys.canvases.detail(canvasId) });
      queryClient.invalidateQueries({ queryKey: queryKeys.canvases.all() });
    },
    onSaveError: (error) => {
      log.error('Auto-save failed:', error);
      // #833: 429 반복 → 영구 비활성화 시 배너로 사용자에게 알림
      if (error.message.includes('too many failures')) {
        setAutoSaveBlocked(true);
      }
    },
  });

  // REFACTOR-EDITOR-002: BUG-SAFARI-FREEZE — beforeunload 정리 (WS disconnect + save cancel)
  useEditorLifecycle({ disconnectWs, cancelSave });

  return { saveNow, autoSaveBlocked };
}
