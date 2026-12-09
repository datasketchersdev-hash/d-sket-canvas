/**
 * useMindmapNodeEdit (#800)
 *
 * Inline editing logic extracted from MindmapNode.tsx.
 * Handles:
 *   - isEditing / editText state
 *   - textarea ref + auto-focus
 *   - double-click and mobile double-tap activation
 *   - blur save, Escape cancel, Enter confirm
 */

import { useState, useRef, useEffect, useCallback, type RefObject } from 'react';
import type * as React from 'react';

import { useCanvasStore } from '@/store/canvasStore';
import { useTouchDoubleTap } from '@/hooks/useTouchDoubleTap';
import type { CanvasNode } from '@/types';

interface UseMindmapNodeEditOptions {
  id: string;
  data: CanvasNode['data'];
}

export function useMindmapNodeEdit({ id, data }: UseMindmapNodeEditOptions) {
  const updateNode = useCanvasStore((s) => s.updateNode);

  const [isEditing, setIsEditing] = useState(false);
  const [editText, setEditText] = useState(data.text || data.label || '');
  const textareaRef = useRef<HTMLTextAreaElement>(null) as RefObject<HTMLTextAreaElement>;

  // Sync editText when node data changes externally
  useEffect(() => {
    setEditText(data.text || data.label || '');
  }, [data.text, data.label]);

  // Auto-focus + select-all when entering edit mode
  useEffect(() => {
    if (isEditing && textareaRef.current) {
      textareaRef.current.focus();
      textareaRef.current.select();
    }
  }, [isEditing]);

  const handleDoubleClick = useCallback(() => {
    if (!(data as { locked?: boolean }).locked) {
      setIsEditing(true);
    }
  }, [data]);

  const handleDoubleTap = useTouchDoubleTap(handleDoubleClick);

  const handleBlur = useCallback(() => {
    setIsEditing(false);
    const currentText = data.text || data.label || '';
    if (editText !== currentText) {
      updateNode(id, { data: { ...data, text: editText } } as Parameters<typeof updateNode>[1]);
    }
  }, [id, data, editText, updateNode]);

  const handleKeyDown = useCallback(
    (e: React.KeyboardEvent) => {
      if (e.key === 'Escape') {
        setIsEditing(false);
        setEditText(data.text || data.label || '');
      }
      if (e.key === 'Enter' && !e.shiftKey) {
        e.preventDefault();
        handleBlur();
      }
      e.stopPropagation();
    },
    [data.text, data.label, handleBlur],
  );

  return {
    isEditing,
    editText,
    setEditText,
    textareaRef,
    handleDoubleClick,
    handleDoubleTap,
    handleBlur,
    handleKeyDown,
  };
}
