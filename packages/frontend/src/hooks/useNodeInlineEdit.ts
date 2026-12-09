/**
 * useNodeInlineEdit — 노드 인라인 텍스트 편집 공통 훅
 *
 * Flowchart Process / StartEnd / Decision 같이 더블클릭으로 인라인 편집을
 * 활성화하는 노드들의 반복 로직(상태/포커스/blur·Escape·Enter·터치 더블탭)을 묶는다.
 *
 * 호출 측 책임:
 * - input 또는 textarea 엘리먼트를 `editorRef`에 연결
 * - 노드별 부가 표시(높이 자동확장, color/label 등)는 컴포넌트/VM에서 별도 처리
 */

import {
  useState,
  useRef,
  useEffect,
  useCallback,
  type KeyboardEvent,
  type RefObject,
} from 'react';
import type { CanvasNodeData } from '@/types';
import { useCanvasActions } from '@/store/canvasStore';
import { useTouchDoubleTap } from '@/hooks/useTouchDoubleTap';

/**
 * - `none`   : Enter 키 처리 없음 (textarea 줄바꿈 허용 등)
 * - `blur`   : Enter → editor.blur() (commit 트리거를 blur로 위임)
 * - `commit` : Enter(Shift 미포함) → preventDefault + handleBlur() 즉시 호출
 */
export type EnterBehavior = 'none' | 'blur' | 'commit';

export interface UseNodeInlineEditOptions {
  id: string;
  data: CanvasNodeData;
  /** Enter 키 동작. 기본값 `'none'` */
  enterBehavior?: EnterBehavior;
  /** `data.locked === true`일 때 더블클릭 진입 무시. 기본값 `false` */
  respectLocked?: boolean;
}

export interface UseNodeInlineEditResult<
  E extends HTMLInputElement | HTMLTextAreaElement,
> {
  isEditing: boolean;
  setIsEditing: (value: boolean) => void;
  text: string;
  setText: (value: string) => void;
  editorRef: RefObject<E>;
  handleDoubleClick: () => void;
  handleDoubleTap: ReturnType<typeof useTouchDoubleTap>;
  handleBlur: () => void;
  handleKeyDown: (e: KeyboardEvent<E>) => void;
}

export function useNodeInlineEdit<
  E extends HTMLInputElement | HTMLTextAreaElement,
>({
  id,
  data,
  enterBehavior = 'none',
  respectLocked = false,
}: UseNodeInlineEditOptions): UseNodeInlineEditResult<E> {
  const [isEditing, setIsEditing] = useState(false);
  const [text, setText] = useState(data.text ?? '');
  const editorRef = useRef<E>(null);
  const { updateNode } = useCanvasActions();

  // 외부 data.text 변경(예: 동시 협업/undo) 시 로컬 state 동기화
  useEffect(() => {
    setText(data.text ?? '');
  }, [data.text]);

  // 편집 진입 시 자동 포커스 + 전체 선택
  useEffect(() => {
    if (isEditing && editorRef.current) {
      editorRef.current.focus();
      editorRef.current.select();
    }
  }, [isEditing]);

  const handleDoubleClick = useCallback(() => {
    if (respectLocked && data.locked) return;
    setIsEditing(true);
  }, [respectLocked, data.locked]);

  const handleDoubleTap = useTouchDoubleTap(handleDoubleClick);

  const handleBlur = useCallback(() => {
    setIsEditing(false);
    if (text !== data.text) {
      updateNode(id, { data: { ...data, text } });
    }
  }, [id, data, text, updateNode]);

  const handleKeyDown = useCallback(
    (e: KeyboardEvent<E>) => {
      if (e.key === 'Escape') {
        setIsEditing(false);
        setText(data.text ?? '');
      } else if (e.key === 'Enter' && enterBehavior !== 'none') {
        // Shift+Enter는 textarea 줄바꿈 허용 (commit 모드 한정)
        if (enterBehavior === 'commit' && !e.shiftKey) {
          e.preventDefault();
          handleBlur();
        } else if (enterBehavior === 'blur') {
          e.preventDefault();
          editorRef.current?.blur();
        }
      }
      e.stopPropagation();
    },
    [data.text, enterBehavior, handleBlur],
  );

  return {
    isEditing,
    setIsEditing,
    text,
    setText,
    editorRef,
    handleDoubleClick,
    handleDoubleTap,
    handleBlur,
    handleKeyDown,
  };
}
