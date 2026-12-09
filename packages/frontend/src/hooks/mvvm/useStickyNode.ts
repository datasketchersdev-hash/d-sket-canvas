/**
 * useStickyNode — #1217 MVVM ViewModel
 *
 * StickyNode 컴포넌트의 비즈니스 로직:
 * - isEditing / text 상태
 * - colorClass 파생
 * - text 동기화 / textarea 포커스 / 모바일 키보드 스크롤 (useEffect)
 * - handleDoubleClick / handleDoubleTap / handleBlur / handleKeyDown / handleWrapperKeyDown
 */

import { useState, useRef, useEffect, useCallback, useMemo } from 'react';
import type { KeyboardEvent, RefObject } from 'react';
import type { CanvasNodeData } from '@/types';
import { useCanvasActions } from '@/store/canvasStore';
import { getStickyColorClass } from '@/lib/node-colors';
import { useTouchDoubleTap } from '@/hooks/useTouchDoubleTap';

export interface UseStickyNodeResult {
  isEditing: boolean;
  text: string;
  setText: (value: string) => void;
  textareaRef: RefObject<HTMLTextAreaElement>;
  colorClass: string;
  handleDoubleClick: () => void;
  handleDoubleTap: ReturnType<typeof useTouchDoubleTap>;
  handleBlur: () => void;
  handleKeyDown: (e: KeyboardEvent<HTMLTextAreaElement>) => void;
  handleWrapperKeyDown: (e: KeyboardEvent<HTMLDivElement>) => void;
}

export function useStickyNode(
  id: string,
  data: CanvasNodeData,
): UseStickyNodeResult {
  const [isEditing, setIsEditing] = useState(false);
  const [text, setText] = useState(data.text ?? '');
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const { updateNode } = useCanvasActions();

  // Default to yellow (3) if no color specified
  const colorClass = useMemo(() => getStickyColorClass(data.color), [data.color]);

  useEffect(() => {
    setText(data.text ?? '');
  }, [data.text]);

  useEffect(() => {
    if (isEditing && textareaRef.current) {
      textareaRef.current.focus();
      textareaRef.current.select();
    }
  }, [isEditing]);

  // #1026: 모바일 소프트 키보드 가림 해소 — visualViewport resize 시 scrollIntoView
  useEffect(() => {
    if (!isEditing) return;
    const vv = window.visualViewport;
    if (!vv) return;
    const handleResize = () => {
      if (textareaRef.current) {
        textareaRef.current.scrollIntoView({ block: 'center', behavior: 'smooth' });
      }
    };
    vv.addEventListener('resize', handleResize);
    return () => vv.removeEventListener('resize', handleResize);
  }, [isEditing]);

  const handleDoubleClick = useCallback(() => {
    if (!data.locked) setIsEditing(true);
  }, [data.locked]);

  const handleDoubleTap = useTouchDoubleTap(handleDoubleClick);

  const handleBlur = useCallback(() => {
    setIsEditing(false);
    if (text !== data.text) {
      updateNode(id, { data: { ...data, text } });
    }
  }, [id, data, text, updateNode]);

  const handleKeyDown = useCallback(
    (e: KeyboardEvent<HTMLTextAreaElement>) => {
      if (e.key === 'Escape') {
        setIsEditing(false);
        setText(data.text ?? '');
      }
      // Shift+Enter or Ctrl+Enter for newline, plain Enter to save
      if (e.key === 'Enter' && !e.shiftKey && !e.ctrlKey) {
        e.preventDefault();
        handleBlur();
      }
      // Stop propagation to prevent canvas shortcuts
      e.stopPropagation();
    },
    [data.text, handleBlur],
  );

  // #1025: Enter / Space on node wrapper → enter edit mode (keyboard a11y)
  const handleWrapperKeyDown = useCallback(
    (e: KeyboardEvent<HTMLDivElement>) => {
      if (isEditing) return;
      if ((e.key === 'Enter' || e.key === ' ') && !data.locked) {
        e.preventDefault();
        e.stopPropagation();
        setIsEditing(true);
      }
    },
    [isEditing, data.locked],
  );

  return {
    isEditing,
    text,
    setText,
    textareaRef,
    colorClass,
    handleDoubleClick,
    handleDoubleTap,
    handleBlur,
    handleKeyDown,
    handleWrapperKeyDown,
  };
}
