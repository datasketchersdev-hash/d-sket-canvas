/**
 * useFlowchartDecisionNode — #1227 MVVM ViewModel
 *
 * FlowchartDecisionNode 비즈니스 로직의 얇은 어댑터.
 * 인라인 편집 공통 로직은 `useNodeInlineEdit`로 위임하고,
 * decision 전용 책임(높이 자동확장, locked 가드)만 여기에 둔다.
 */

import { useRef, useLayoutEffect, type RefObject } from 'react';
import type { CanvasNodeData } from '@/types';
import { useCanvasActions } from '@/store/canvasStore';
import { useNodeInlineEdit } from '@/hooks/useNodeInlineEdit';
import type { useTouchDoubleTap } from '@/hooks/useTouchDoubleTap';

export interface UseFlowchartDecisionNodeResult {
  isEditing: boolean;
  text: string;
  setText: (value: string) => void;
  textareaRef: RefObject<HTMLTextAreaElement>;
  outerRef: RefObject<HTMLDivElement>;
  handleDoubleClick: () => void;
  handleDoubleTap: ReturnType<typeof useTouchDoubleTap>;
  handleBlur: () => void;
  handleKeyDown: (e: React.KeyboardEvent<HTMLTextAreaElement>) => void;
}

export function useFlowchartDecisionNode(
  id: string,
  data: CanvasNodeData,
): UseFlowchartDecisionNodeResult {
  const outerRef = useRef<HTMLDivElement>(null);
  const { updateNode } = useCanvasActions();

  const inline = useNodeInlineEdit<HTMLTextAreaElement>({
    id,
    data,
    enterBehavior: 'commit',
    respectLocked: true,
  });

  // #931: 텍스트 변경 시 노드 높이 자동 확장
  useLayoutEffect(() => {
    if (inline.isEditing || !outerRef.current) return;
    const { scrollHeight, clientHeight } = outerRef.current;
    if (scrollHeight > clientHeight + 1) {
      updateNode(id, { style: { height: scrollHeight } }, { source: 'measurement' });
    }
  }, [data.text, inline.isEditing, id, updateNode]);

  return {
    isEditing: inline.isEditing,
    text: inline.text,
    setText: inline.setText,
    textareaRef: inline.editorRef,
    outerRef,
    handleDoubleClick: inline.handleDoubleClick,
    handleDoubleTap: inline.handleDoubleTap,
    handleBlur: inline.handleBlur,
    handleKeyDown: inline.handleKeyDown,
  };
}
