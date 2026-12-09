/**
 * useMobileNodeBarVM — ViewModel for MobileNodeBar (#1211)
 *
 * Extracts all stateful logic from MobileNodeBar:
 * - canUndo/canRedo/undo/redo from canvasStore
 * - openCategory + popupStyle state
 * - barRef
 * - handleCategoryClick
 * - useEffect: outside-click dismiss + touchmove prevent
 * - isSelectMode derived value
 */
import { useState, useEffect, useRef, useCallback } from 'react';
import { useTranslation } from 'react-i18next';

import { useCanvasStore } from '@/store/canvasStore';
import { type ToolMode } from '@/hooks/useCanvasGestures';

type CategoryId = 'flowchart' | 'mindmap' | 'erd' | 'etc';

export function useMobileNodeBarVM({ toolMode }: { toolMode: ToolMode }) {
  const { t } = useTranslation('canvas');

  const canUndo = useCanvasStore((s) => s.canUndo);
  const canRedo = useCanvasStore((s) => s.canRedo);
  const undo = useCanvasStore((s) => s.undo);
  const redo = useCanvasStore((s) => s.redo);

  const [openCategory, setOpenCategory] = useState<CategoryId | null>(null);
  const [popupStyle, setPopupStyle] = useState({ left: 0, bottom: 0 });
  const barRef = useRef<HTMLDivElement>(null);

  const handleCategoryClick = useCallback(
    (catId: CategoryId, btn: HTMLButtonElement) => {
      if (openCategory === catId) {
        setOpenCategory(null);
        return;
      }
      const rect = btn.getBoundingClientRect();
      const barH = barRef.current?.offsetHeight ?? 72;
      setPopupStyle({ left: rect.left, bottom: barH });
      setOpenCategory(catId);
    },
    [openCategory],
  );

  // 팝업 외부 클릭 시 닫기
  useEffect(() => {
    if (!openCategory) return;
    const handler = (e: MouseEvent) => {
      const target = e.target as HTMLElement;
      if (target.closest('[data-nodebar-popup]')) return;
      if (target.closest('[data-nodebar-catbtn]')) return;
      setOpenCategory(null);
    };
    document.addEventListener('pointerdown', handler);
    return () => document.removeEventListener('pointerdown', handler);
  }, [openCategory]);

  // 모바일: 바 터치 시 세로 스크롤 전파 방지 (#682)
  useEffect(() => {
    const el = barRef.current;
    if (!el) return;
    const prevent = (e: TouchEvent) => {
      const target = e.target as HTMLElement;
      if (target.closest('[data-scrollable]')) return;
      e.preventDefault();
    };
    el.addEventListener('touchmove', prevent, { passive: false });
    return () => el.removeEventListener('touchmove', prevent);
  }, []);

  const isSelectMode = toolMode === 'select';

  return {
    t,
    canUndo,
    canRedo,
    undo,
    redo,
    openCategory,
    setOpenCategory,
    popupStyle,
    barRef,
    handleCategoryClick,
    isSelectMode,
  };
}
