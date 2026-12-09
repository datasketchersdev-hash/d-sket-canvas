/**
 * useMarkdownNode — #1210 MVVM ViewModel
 *
 * MarkdownNode 컴포넌트의 비즈니스 로직 캡슐화:
 * - isEditing / content 상태 + data.content 와 동기화
 * - data.locked 가드 + 더블클릭/더블탭으로 편집 모드 진입
 * - debounce 된 편집기 onChange (500ms) — 언마운트/blur 시 flush
 * - handleBlur — 변경 시에만 store 업데이트
 * - toggleCheckbox — GFM 태스크 체크박스 토글 (regex)
 * - handleEditorKeyDown — Escape 시 변경 취소 + 원본 복구
 *
 * View(MarkdownNode.tsx) 는 이 훅 결과만 소비. 순수 함수 isSafeHref 도 export.
 */

import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type MutableRefObject,
} from 'react';

import { useTouchDoubleTap } from '@/hooks/useTouchDoubleTap';
import { useCanvasActions } from '@/store/canvasStore';
import type { CanvasNodeData } from '@/types';

const EDITOR_DEBOUNCE_MS = 500;

/** Returns true for hrefs that are safe to render as anchors */
export function isSafeHref(href: string | undefined): boolean {
  if (!href) return false;
  const lower = href.trim().toLowerCase();
  return (
    lower.startsWith('http://') ||
    lower.startsWith('https://') ||
    lower.startsWith('mailto:') ||
    lower.startsWith('/')
  );
}

export interface UseMarkdownNodeOptions {
  id: string;
  data: CanvasNodeData;
}

export interface UseMarkdownNodeResult {
  isEditing: boolean;
  content: string;
  setContent: (v: string) => void;
  checkboxIndexRef: MutableRefObject<number>;
  handleDoubleClick: () => void;
  handleDoubleTap: ReturnType<typeof useTouchDoubleTap>;
  handleBlur: () => void;
  toggleCheckbox: (index: number) => void;
  handleEditorChange: (markdown: string) => void;
  handleEditorKeyDown: (e: KeyboardEvent) => void;
}

export function useMarkdownNode({ id, data }: UseMarkdownNodeOptions): UseMarkdownNodeResult {
  const [isEditing, setIsEditing] = useState(false);
  const [content, setContent] = useState((data.content as string | undefined) ?? '');
  const checkboxIndexRef = useRef(0);
  const { updateNode } = useCanvasActions();
  // #1040: Debounce timer ref — persists updateNode calls during editing (500ms delay)
  const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    setContent((data.content as string | undefined) ?? '');
  }, [data.content]);

  // #1040: Cleanup debounce timer on unmount
  useEffect(() => {
    return () => {
      if (debounceRef.current !== null) clearTimeout(debounceRef.current);
    };
  }, []);

  const handleDoubleClick = useCallback(() => {
    if (!data.locked) {
      setIsEditing(true);
    }
  }, [data.locked]);

  const handleDoubleTap = useTouchDoubleTap(handleDoubleClick);

  const handleBlur = useCallback(() => {
    setIsEditing(false);
    // Flush any pending debounced update immediately on blur
    if (debounceRef.current !== null) {
      clearTimeout(debounceRef.current);
      debounceRef.current = null;
    }
    if (content !== data.content) {
      updateNode(id, { data: { ...data, content } });
    }
  }, [id, data, content, updateNode]);

  /** Toggle the nth GFM task-list checkbox in the content string */
  const toggleCheckbox = useCallback(
    (index: number) => {
      let count = -1;
      const newContent = content.replace(
        /^([ \t]*[-*+] \[)([ x])(\])/gm,
        (match, prefix, checked, suffix) => {
          count++;
          if (count === index) {
            return `${prefix}${checked === ' ' ? 'x' : ' '}${suffix}`;
          }
          return match;
        },
      );
      setContent(newContent);
      updateNode(id, { data: { ...data, content: newContent } });
    },
    [content, id, data, updateNode],
  );

  const handleEditorChange = useCallback(
    (markdown: string) => {
      setContent(markdown);
      // #1040: Debounce store update — avoids hammering Zustand on every keystroke
      if (debounceRef.current !== null) clearTimeout(debounceRef.current);
      debounceRef.current = setTimeout(() => {
        debounceRef.current = null;
        updateNode(id, { data: { ...data, content: markdown } });
      }, EDITOR_DEBOUNCE_MS);
    },
    [id, data, updateNode],
  );

  const handleEditorKeyDown = useCallback(
    (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setIsEditing(false);
        setContent((data.content as string | undefined) ?? '');
      }
    },
    [data.content],
  );

  return {
    isEditing,
    content,
    setContent,
    checkboxIndexRef,
    handleDoubleClick,
    handleDoubleTap,
    handleBlur,
    toggleCheckbox,
    handleEditorChange,
    handleEditorKeyDown,
  };
}
