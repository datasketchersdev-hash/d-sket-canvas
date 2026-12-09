import { useRef, useLayoutEffect } from 'react';
import { useTranslation } from 'react-i18next';

import type { CanvasNode } from '@/types';
import { useCanvasActions } from '@/store/canvasStore';
import { useNodeInlineEdit } from '@/hooks/useNodeInlineEdit';

export function useFlowchartProcessNode({
  id,
  data,
}: {
  id: string;
  data: CanvasNode['data'];
}) {
  const { t } = useTranslation('canvas');
  const containerRef = useRef<HTMLDivElement>(null);
  const { updateNode } = useCanvasActions();

  const inline = useNodeInlineEdit<HTMLTextAreaElement>({ id, data });

  // #931: 텍스트 변경 시 노드 높이 자동 확장
  useLayoutEffect(() => {
    if (inline.isEditing || !containerRef.current) return;
    const { scrollHeight, clientHeight } = containerRef.current;
    if (scrollHeight > clientHeight + 1) {
      updateNode(id, { style: { height: scrollHeight } }, { source: 'measurement' });
    }
  }, [data.text, inline.isEditing, id, updateNode]);

  return {
    t,
    isEditing: inline.isEditing,
    setIsEditing: inline.setIsEditing,
    text: inline.text,
    setText: inline.setText,
    textareaRef: inline.editorRef,
    containerRef,
    handleBlur: inline.handleBlur,
    handleKeyDown: inline.handleKeyDown,
    handleDoubleTap: inline.handleDoubleTap,
  };
}
