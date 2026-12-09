/**
 * useNodeEditing — #788 노드 편집 상태 관리 공통 훅
 *
 * 11개 노드 컴포넌트에서 반복되는 isEditing / onDoubleClick / onBlur / onKeyDown 패턴을 추출.
 */

import { useState, useCallback, useEffect, type RefObject } from 'react';

interface UseNodeEditingOptions {
  /** Whether the node is locked (blocks editing) */
  locked?: boolean;
  /** Ref to the editing element — auto-focused on edit start */
  ref?: RefObject<HTMLElement | null>;
}

interface UseNodeEditingReturn {
  isEditing: boolean;
  setIsEditing: (v: boolean) => void;
  /** Double-click handler (respects locked state) */
  handleDoubleClick: () => void;
  /** Blur handler — call with save logic */
  handleEditEnd: () => void;
  /** Escape key handler — cancels editing */
  handleKeyDown: (e: React.KeyboardEvent) => void;
}

export function useNodeEditing({ locked, ref }: UseNodeEditingOptions = {}): UseNodeEditingReturn {
  const [isEditing, setIsEditing] = useState(false);

  useEffect(() => {
    if (isEditing && ref?.current) {
      ref.current.focus();
      if ('select' in ref.current && typeof ref.current.select === 'function') {
        (ref.current as HTMLInputElement).select();
      }
    }
  }, [isEditing, ref]);

  const handleDoubleClick = useCallback(() => {
    if (!locked) setIsEditing(true);
  }, [locked]);

  const handleEditEnd = useCallback(() => {
    setIsEditing(false);
  }, []);

  const handleKeyDown = useCallback(
    (e: React.KeyboardEvent) => {
      if (e.key === 'Escape') {
        setIsEditing(false);
      }
      e.stopPropagation();
    },
    [],
  );

  return { isEditing, setIsEditing, handleDoubleClick, handleEditEnd, handleKeyDown };
}
