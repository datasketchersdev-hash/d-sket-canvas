import { useState, useRef, useCallback, useEffect } from 'react';

import { useHistoryStore } from '@/store/historyStore';
import { useCanvasStore } from '@/store/canvasStore';

interface HistoryToast {
  type: 'undo' | 'redo';
  message: string;
}

interface UseHistoryToastReturn {
  historyToast: HistoryToast | null;
  handleUndo: (description: string | null) => void;
  handleRedo: (description: string | null) => void;
  handleCommandPaletteUndo: () => void;
  handleCommandPaletteRedo: () => void;
}

/**
 * REFACTOR-EDITOR-002: undo/redo 토스트 알림 + CommandPalette 연동 훅
 * - 2초 후 자동 dismiss (내부 타이머 관리)
 * - CommandPalette에서 Undo/Redo 직접 실행 (키보드 단축키와 동일한 로직)
 */
export function useHistoryToast(): UseHistoryToastReturn {
  const [historyToast, setHistoryToast] = useState<HistoryToast | null>(null);
  const historyToastTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // #652: clear pending toast timer on unmount to prevent setState on unmounted component
  useEffect(() => {
    return () => {
      if (historyToastTimeoutRef.current) {
        clearTimeout(historyToastTimeoutRef.current);
      }
    };
  }, []);

  const showToast = useCallback((type: 'undo' | 'redo', message: string) => {
    setHistoryToast({ type, message });
    if (historyToastTimeoutRef.current) {
      clearTimeout(historyToastTimeoutRef.current);
    }
    historyToastTimeoutRef.current = setTimeout(() => {
      setHistoryToast(null);
      historyToastTimeoutRef.current = null;
    }, 2000);
  }, []);

  const handleUndo = useCallback(
    (description: string | null) => {
      if (description) showToast('undo', `Undone: ${description}`);
    },
    [showToast],
  );

  const handleRedo = useCallback(
    (description: string | null) => {
      if (description) showToast('redo', `Redone: ${description}`);
    },
    [showToast],
  );

  const handleCommandPaletteUndo = useCallback(() => {
    const { undo, canUndo } = useHistoryStore.getState();
    const { applyHistoryEntry } = useCanvasStore.getState();
    if (canUndo()) {
      const entry = undo();
      if (entry) {
        applyHistoryEntry(entry, 'undo');
        handleUndo(entry.description);
      }
    }
  }, [handleUndo]);

  const handleCommandPaletteRedo = useCallback(() => {
    const { redo, canRedo } = useHistoryStore.getState();
    const { applyHistoryEntry } = useCanvasStore.getState();
    if (canRedo()) {
      const entry = redo();
      if (entry) {
        applyHistoryEntry(entry, 'redo');
        handleRedo(entry.description);
      }
    }
  }, [handleRedo]);

  return {
    historyToast,
    handleUndo,
    handleRedo,
    handleCommandPaletteUndo,
    handleCommandPaletteRedo,
  };
}
