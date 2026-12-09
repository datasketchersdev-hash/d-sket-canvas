/**
 * useERDEntityNode — #1216 MVVM ViewModel
 *
 * ERDEntityNode 컴포넌트의 비즈니스 로직:
 * - isEditing / draftText 상태
 * - entityName / attributes 파생 (parseERDText)
 * - headerClass / borderClass 파생 (color 매핑)
 * - data.text 동기화 / textarea 포커스 (useEffect)
 * - handleDoubleClick / handleDoubleTap / commitEdit / handleBlur / handleKeyDown
 */

import { useState, useRef, useEffect, useCallback, useMemo } from 'react';
import type { KeyboardEvent, RefObject } from 'react';
import type { CanvasNodeData } from '@/types';
import { useCanvasActions } from '@/store/canvasStore';
import { useTouchDoubleTap } from '@/hooks/useTouchDoubleTap';

// ── ERD color maps (module-level, no re-alloc per render) ─────────────────────

const colorHeaderClasses: Record<string, string> = {
  '1': 'bg-red-500 text-white dark:bg-red-700',
  '2': 'bg-orange-500 text-white dark:bg-orange-700',
  '3': 'bg-yellow-500 text-white dark:bg-yellow-600',
  '4': 'bg-green-500 text-white dark:bg-green-700',
  '5': 'bg-blue-500 text-white dark:bg-blue-700',
  '6': 'bg-purple-500 text-white dark:bg-purple-700',
};

const colorBorderClasses: Record<string, string> = {
  '1': 'border-red-400 dark:border-red-600',
  '2': 'border-orange-400 dark:border-orange-600',
  '3': 'border-yellow-400 dark:border-yellow-600',
  '4': 'border-green-400 dark:border-green-600',
  '5': 'border-blue-400 dark:border-blue-600',
  '6': 'border-purple-400 dark:border-purple-600',
};

// ── ERD data types & helpers ──────────────────────────────────────────────────

export interface ERDAttribute {
  kind: 'pk' | 'fk' | 'regular';
  name: string;
  type: string;
}

/**
 * Parse `data.text` into entity name + attribute rows.
 * Format: First line → entity name, remaining lines → PK/FK/regular attributes.
 */
export function parseERDText(raw: string): { entityName: string; attributes: ERDAttribute[] } {
  const lines = raw.split('\n').map((l) => l.trim()).filter(Boolean);
  const entityName = lines[0] ?? 'Entity';
  const attributes: ERDAttribute[] = lines.slice(1).map((line): ERDAttribute => {
    const pkMatch = line.match(/^PK\s+(\S+)\s*:\s*(.+)$/i);
    if (pkMatch?.[1] && pkMatch[2]) return { kind: 'pk', name: pkMatch[1], type: pkMatch[2].trim() };

    const fkMatch = line.match(/^FK\s+(\S+)\s*:\s*(.+)$/i);
    if (fkMatch?.[1] && fkMatch[2]) return { kind: 'fk', name: fkMatch[1], type: fkMatch[2].trim() };

    const regular = line.match(/^(\S+)\s*:\s*(.+)$/);
    if (regular?.[1] && regular[2]) return { kind: 'regular', name: regular[1], type: regular[2].trim() };

    return { kind: 'regular', name: line, type: '' };
  });
  return { entityName, attributes };
}

/** ERD 속성 타입별 색상 클래스 반환 */
export function getTypeColorClass(type: string): string {
  const t = type.toLowerCase();
  if (t === 'uuid')                                                    return 'text-purple-500 dark:text-purple-400';
  if (t === 'string' || t === 'varchar' || t === 'text')               return 'text-green-600 dark:text-green-400';
  if (t === 'integer' || t === 'int' || t === 'bigint' || t === 'number') return 'text-blue-500 dark:text-blue-400';
  if (t === 'boolean' || t === 'bool')                                 return 'text-amber-500 dark:text-amber-400';
  if (t === 'timestamp' || t === 'date' || t === 'datetime')           return 'text-cyan-500 dark:text-cyan-400';
  return 'text-slate-400 dark:text-slate-500';
}

/** 편집 textarea에 표시할 힌트 텍스트 */
export const ERD_EDIT_PLACEHOLDER = `EntityName
PK id: UUID
FK authorId: UUID
name: string
createdAt: timestamp`;

// ── Hook ──────────────────────────────────────────────────────────────────────

export interface UseERDEntityNodeResult {
  isEditing: boolean;
  draftText: string;
  setDraftText: (value: string) => void;
  textareaRef: RefObject<HTMLTextAreaElement>;
  entityName: string;
  attributes: ERDAttribute[];
  headerClass: string;
  borderClass: string;
  handleDoubleClick: () => void;
  handleDoubleTap: ReturnType<typeof useTouchDoubleTap>;
  handleBlur: () => void;
  handleKeyDown: (e: KeyboardEvent<HTMLTextAreaElement>) => void;
}

export function useERDEntityNode(
  id: string,
  data: CanvasNodeData,
): UseERDEntityNodeResult {
  const [isEditing, setIsEditing] = useState(false);
  const [draftText, setDraftText] = useState(data.text ?? '');
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const { updateNode } = useCanvasActions();

  const { entityName, attributes } = useMemo(
    () => parseERDText(data.text ?? ''),
    [data.text],
  );

  // #33: ERD 기본 색상을 teal로 변경
  const headerClass = data.color
    ? (colorHeaderClasses[data.color] ?? 'bg-teal-600 text-white')
    : 'bg-teal-600 text-white dark:bg-teal-700';

  const borderClass = data.color
    ? (colorBorderClasses[data.color] ?? 'border-teal-400')
    : 'border-teal-400 dark:border-teal-500';

  // data.text가 외부에서 바뀌면 draft도 동기화 (협업 등)
  useEffect(() => {
    if (!isEditing) {
      setDraftText(data.text ?? '');
    }
  }, [data.text, isEditing]);

  // 편집 진입 시 textarea에 포커스 + 전체 선택
  useEffect(() => {
    if (isEditing && textareaRef.current) {
      textareaRef.current.focus();
      textareaRef.current.select();
    }
  }, [isEditing]);

  const handleDoubleClick = useCallback(() => {
    if (!data.locked) {
      setDraftText(data.text ?? '');
      setIsEditing(true);
    }
  }, [data.locked, data.text]);

  // 모바일 더블탭 → 편집 진입 (UX-001)
  const handleDoubleTap = useTouchDoubleTap(handleDoubleClick);

  const commitEdit = useCallback(() => {
    setIsEditing(false);
    if (draftText !== data.text) {
      updateNode(id, { data: { ...data, text: draftText } });
    }
  }, [id, data, draftText, updateNode]);

  const handleBlur = useCallback(() => {
    commitEdit();
  }, [commitEdit]);

  const handleKeyDown = useCallback(
    (e: KeyboardEvent<HTMLTextAreaElement>) => {
      if (e.key === 'Escape') {
        setIsEditing(false);
        setDraftText(data.text ?? '');
      }
      // Ctrl+Enter or Cmd+Enter → 저장
      if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) {
        e.preventDefault();
        commitEdit();
      }
      // 캔버스 단축키 전파 차단
      e.stopPropagation();
    },
    [data.text, commitEdit],
  );

  return {
    isEditing,
    draftText,
    setDraftText,
    textareaRef,
    entityName,
    attributes,
    headerClass,
    borderClass,
    handleDoubleClick,
    handleDoubleTap,
    handleBlur,
    handleKeyDown,
  };
}
