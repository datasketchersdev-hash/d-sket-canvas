/**
 * UndoRedoButtons ViewModel
 *
 * 두 스토어(historyStore + canvasStore)에 흩어진 상태를 흡수.
 * #141: canvasStore.undo/redo가 applyHistoryEntry까지 호출하므로 실행 진입점은 canvasStore.
 */
import { useCallback } from 'react';

import {
  useHistoryStore,
  useUndoStack,
  useRedoStack,
} from '@/store/historyStore';
import { useCanvasStore } from '@/store/canvasStore';
import type { HistoryEntry } from '@/types/history';

export interface UseUndoRedoVMOptions {
  onUndo?: () => void;
  onRedo?: () => void;
  /** 드롭다운에 보일 최근 항목 개수 */
  maxDropdownItems?: number;
}

export interface UseUndoRedoVMResult {
  // 상태
  canUndo: boolean;
  canRedo: boolean;
  undoDescription: string;
  redoDescription: string;
  recentUndoItems: HistoryEntry[];
  recentRedoItems: HistoryEntry[];
  // 핸들러
  handleUndo: () => void;
  handleRedo: () => void;
  handleUndoMultiple: (count: number) => void;
  handleRedoMultiple: (count: number) => void;
}

export function useUndoRedoVM({
  onUndo,
  onRedo,
  maxDropdownItems = 10,
}: UseUndoRedoVMOptions = {}): UseUndoRedoVMResult {
  const { getUndoDescription, getRedoDescription } = useHistoryStore();
  // #141: canvasStore.undo/redo가 applyHistoryEntry까지 호출
  const canUndo = useCanvasStore((state) => state.canUndo);
  const canRedo = useCanvasStore((state) => state.canRedo);
  const undo = useCanvasStore((state) => state.undo);
  const redo = useCanvasStore((state) => state.redo);
  const undoStack = useUndoStack();
  const redoStack = useRedoStack();

  const handleUndo = useCallback(() => {
    if (canUndo) {
      undo();
      onUndo?.();
    }
  }, [undo, canUndo, onUndo]);

  const handleRedo = useCallback(() => {
    if (canRedo) {
      redo();
      onRedo?.();
    }
  }, [redo, canRedo, onRedo]);

  const handleUndoMultiple = useCallback(
    (count: number) => {
      for (let i = 0; i < count; i++) {
        if (!canUndo) break;
        undo();
      }
      onUndo?.();
    },
    [undo, canUndo, onUndo],
  );

  const handleRedoMultiple = useCallback(
    (count: number) => {
      for (let i = 0; i < count; i++) {
        if (!canRedo) break;
        redo();
      }
      onRedo?.();
    },
    [redo, canRedo, onRedo],
  );

  // 최근 N개 (역순 — 최신부터)
  const recentUndoItems = [...undoStack].reverse().slice(0, maxDropdownItems);
  const recentRedoItems = [...redoStack].reverse().slice(0, maxDropdownItems);

  return {
    canUndo,
    canRedo,
    undoDescription: getUndoDescription() ?? '',
    redoDescription: getRedoDescription() ?? '',
    recentUndoItems,
    recentRedoItems,
    handleUndo,
    handleRedo,
    handleUndoMultiple,
    handleRedoMultiple,
  };
}
