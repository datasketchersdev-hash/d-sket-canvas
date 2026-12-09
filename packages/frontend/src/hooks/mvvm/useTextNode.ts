/**
 * useTextNode — #1214 MVVM ViewModel
 *
 * TextNode 컴포넌트의 비즈니스 로직:
 * - isEditing / text 상태
 * - colorClass / roleClass 파생
 * - 높이 자동 확장 (useLayoutEffect)
 * - text 동기화 / textarea 포커스 / 모바일 키보드 스크롤 (useEffect)
 * - handleDoubleClick / handleDoubleTap / handleBlur / handleKeyDown / handleWrapperKeyDown
 */

import {
  useState,
  useRef,
  useEffect,
  useLayoutEffect,
  useCallback,
  useMemo,
} from 'react';
import type { KeyboardEvent, RefObject } from 'react';
import type { CanvasNodeData } from '@/types';
import { useCanvasActions } from '@/store/canvasStore';
import { getNodeColorClass } from '@/lib/node-colors';
import { useTouchDoubleTap } from '@/hooks/useTouchDoubleTap';

// ── Role class map (module-level) ─────────────────────────────────────────────

export const roleClasses: Record<string, string> = {
  // Flowchart
  'flowchart-start':    'rounded-full border-2 border-green-400 bg-green-50 dark:border-green-600 dark:bg-green-950/30',
  'flowchart-end':      'rounded-full border-2 border-red-400 bg-red-50 dark:border-red-600 dark:bg-red-950/30',
  'flowchart-decision': 'rounded-lg border-2 border-amber-400 bg-amber-50 italic dark:border-amber-600 dark:bg-amber-950/30',
  'flowchart-process':  'border-l-4 border-l-blue-500 shadow-sm bg-blue-50/50 dark:bg-blue-950/20',
  // Mindmap
  'mindmap-root':       'rounded-2xl shadow-xl text-lg font-bold border-2 border-violet-400 bg-violet-50 dark:border-violet-500 dark:bg-violet-950/30',
  'mindmap-branch':     'rounded-xl shadow-md font-semibold border-l-4 border-l-purple-400 bg-purple-50/50 dark:bg-purple-950/20',
  'mindmap-leaf':       'rounded-full !py-1 !px-4 text-xs bg-fuchsia-50 border border-fuchsia-200 dark:bg-fuchsia-950/20 dark:border-fuchsia-800',
  // Meeting decision tree
  'meeting-root':       'rounded-xl border-2 border-slate-400 bg-slate-50 font-semibold dark:border-slate-600 dark:bg-slate-950/30',
  agenda:               'border-l-4 border-l-sky-500 bg-sky-50/60 font-semibold dark:bg-sky-950/25',
  issue:                'border-l-4 border-l-indigo-500 bg-indigo-50/60 dark:bg-indigo-950/25',
  option:               'border-l-4 border-l-cyan-500 bg-cyan-50/60 dark:bg-cyan-950/25',
  evidence:             'border-dashed border-slate-300 bg-slate-50/60 text-[var(--color-text-secondary)] dark:border-slate-700 dark:bg-slate-950/20',
  decision:             'border-2 border-emerald-500 bg-emerald-50 font-semibold dark:border-emerald-600 dark:bg-emerald-950/25',
  action:               'border-l-4 border-l-blue-500 bg-blue-50/60 dark:bg-blue-950/25',
  risk:                 'border-2 border-rose-400 bg-rose-50 dark:border-rose-600 dark:bg-rose-950/25',
  'parking-lot':        'border-dashed border-zinc-300 bg-zinc-50/70 text-[var(--color-text-secondary)] dark:border-zinc-700 dark:bg-zinc-950/20',
  // ERD
  'erd-entity':         'border-t-4 border-t-teal-500 font-mono shadow-sm bg-teal-50/50 dark:bg-teal-950/20',
  'erd-junction':       'border-t-4 border-t-teal-500 font-mono',
  // Sequence
  'sequence-participant': 'border-b-[3px] border-b-orange-400 font-bold bg-orange-50/50 dark:bg-orange-950/20',
  'sequence-message':     'border-dashed border-orange-300 text-xs dark:border-orange-700',
  // Org Chart
  'orgchart-exec':    'shadow-lg border-2 border-indigo-400 bg-indigo-50 dark:border-indigo-500 dark:bg-indigo-950/30',
  'orgchart-manager': 'shadow-md border-l-4 border-l-indigo-300',
  'orgchart-member':  'shadow-sm text-sm',
  // Timeline
  'timeline-event':     'border-l-4 border-l-cyan-500 bg-cyan-50/50 dark:bg-cyan-950/20',
  'timeline-milestone': 'rounded-full border-2 border-rose-400 bg-rose-50 font-bold dark:border-rose-600 dark:bg-rose-950/30',
};

// ── Hook ──────────────────────────────────────────────────────────────────────

export interface UseTextNodeResult {
  isEditing: boolean;
  text: string;
  setText: (value: string) => void;
  textareaRef: RefObject<HTMLTextAreaElement>;
  innerRef: RefObject<HTMLDivElement>;
  colorClass: string;
  roleClass: string;
  handleDoubleClick: () => void;
  handleDoubleTap: ReturnType<typeof useTouchDoubleTap>;
  handleBlur: () => void;
  handleKeyDown: (e: KeyboardEvent<HTMLTextAreaElement>) => void;
  handleWrapperKeyDown: (e: KeyboardEvent<HTMLDivElement>) => void;
}

export function useTextNode(
  id: string,
  data: CanvasNodeData,
): UseTextNodeResult {
  const [isEditing, setIsEditing] = useState(false);
  const agenda = data.meetingAgenda;
  const insight = agenda?.kind === 'insight' ? agenda.note : undefined;
  const editsLabel = Boolean(agenda || data.speakerTurns?.length);
  const editableText = insight?.implication ?? (editsLabel ? data.label || data.text || '' : data.text ?? '');
  const [text, setText] = useState(editableText);
  const originalDraft = useRef<string | undefined>(undefined);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  // #931: 내용 높이 측정용 ref (overflow-hidden 내부 div)
  const innerRef = useRef<HTMLDivElement>(null);
  const { updateNode } = useCanvasActions();

  // #931: 텍스트 변경 시 노드 높이 자동 확장 (AI 생성 노드 텍스트 잘림 방지)
  useLayoutEffect(() => {
    if (isEditing || !innerRef.current) return;
    const { scrollHeight, clientHeight } = innerRef.current;
    if (scrollHeight > clientHeight + 1) {
      updateNode(id, { style: { height: scrollHeight + 24 } }, { source: 'measurement' }); // 24 = p-3 outer padding (12×2)
    }
  }, [data.text, isEditing, id, updateNode]);

  const colorClass = useMemo(
    () => getNodeColorClass(
      data.color,
      'border-[var(--color-border)] bg-[var(--color-surface)] text-[var(--color-text-primary)]',
    ),
    [data.color],
  );

  const roleClass = useMemo(() => {
    const role = data.diagramRole as string | undefined;
    return role ? (roleClasses[role] ?? '') : '';
  }, [data.diagramRole]);

  useEffect(() => {
    if (!isEditing) setText(editableText);
  }, [editableText, isEditing]);

  useEffect(() => {
    if (isEditing && textareaRef.current) {
      textareaRef.current.focus();
      textareaRef.current.select();
    }
  }, [isEditing]);

  // #1026: 모바일 소프트 키보드 가림 해소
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
    if (data.locked || originalDraft.current !== undefined) return;
    originalDraft.current = editableText;
    setText(editableText);
    setIsEditing(true);
  }, [data.locked, editableText]);

  // 모바일 더블탭 → 편집 진입 (UX-001)
  const handleDoubleTap = useTouchDoubleTap(handleDoubleClick);

  const handleBlur = useCallback(() => {
    const original = originalDraft.current;
    originalDraft.current = undefined;
    setIsEditing(false);
    if (original === undefined || text === original || text === editableText || data.locked) return;
    const changes = agenda && insight
      ? { meetingAgenda: { ...agenda, note: { ...insight, implication: text } } }
      : editsLabel ? { label: text, text: agenda || data.text === editableText ? text : data.text } : { text };
    updateNode(id, { data: { ...data, ...changes } });
  }, [id, data, text, editableText, editsLabel, agenda, insight, updateNode]);

  const handleKeyDown = useCallback(
    (e: KeyboardEvent<HTMLTextAreaElement>) => {
      // Keep editor keys off the canvas, but let the input method handle composition keys.
      e.stopPropagation();
      if (e.nativeEvent.isComposing || e.nativeEvent.keyCode === 229) return;

      if (e.key === 'Escape') {
        originalDraft.current = undefined;
        setIsEditing(false);
        setText(editableText);
      }
      // Shift+Enter or Ctrl+Enter for newline, plain Enter to save
      if (e.key === 'Enter' && !e.shiftKey && !e.ctrlKey) {
        e.preventDefault();
        handleBlur();
      }
    },
    [editableText, handleBlur],
  );

  // #1025: Enter / Space on node wrapper → enter edit mode (keyboard a11y)
  const handleWrapperKeyDown = useCallback(
    (e: KeyboardEvent<HTMLDivElement>) => {
      if (isEditing) return;
      if ((e.key === 'Enter' || e.key === ' ') && !data.locked) {
        e.preventDefault();
        e.stopPropagation();
        handleDoubleClick();
      }
    },
    [isEditing, data.locked, handleDoubleClick],
  );

  return {
    isEditing,
    text,
    setText,
    textareaRef,
    innerRef,
    colorClass,
    roleClass,
    handleDoubleClick,
    handleDoubleTap,
    handleBlur,
    handleKeyDown,
    handleWrapperKeyDown,
  };
}
