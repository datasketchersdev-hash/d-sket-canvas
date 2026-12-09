/**
 * useMindmapShared — MindmapNode inline-editing + collapse ViewModel hook
 *
 * Extracted from MindmapShared.tsx (#1236)
 */

import { useState, useRef, useEffect, useCallback } from 'react';
import { useCanvasStore } from '@/store/canvasStore';
import { useTouchDoubleTap } from '@/hooks/useTouchDoubleTap';
import type { CanvasNode } from '@/types';

/** Shared inline-editing + collapse state hook for all Mindmap node variants */
export function useMindmapNode(id: string, data: CanvasNode['data']) {
  const collapsed = (data as { collapsed?: boolean }).collapsed ?? false;
  const updateNode = useCanvasStore((s) => s.updateNode);

  const [isEditing, setIsEditing] = useState(false);
  const [editText, setEditText] = useState(data.text || data.label || '');
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    setEditText(data.text || data.label || '');
  }, [data.text, data.label]);

  useEffect(() => {
    if (isEditing && textareaRef.current) {
      textareaRef.current.focus();
      textareaRef.current.select();
    }
  }, [isEditing]);

  const handleDoubleClick = useCallback(() => {
    if (!(data as { locked?: boolean }).locked) setIsEditing(true);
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

  const toggleCollapse = useCallback(
    (e: React.MouseEvent) => {
      e.stopPropagation();
      updateNode(id, { data: { ...data, collapsed: !collapsed } } as Parameters<typeof updateNode>[1]);
    },
    [id, data, collapsed, updateNode],
  );

  return {
    collapsed,
    isEditing,
    editText,
    setEditText,
    textareaRef,
    handleDoubleClick,
    handleDoubleTap,
    handleBlur,
    handleKeyDown,
    toggleCollapse,
  };
}
