import { useMemo, useState, useRef, useEffect, useCallback } from 'react';
import { useTranslation } from 'react-i18next';

import type { CanvasNode } from '@/types';
import { useCanvasActions } from '@/store/canvasStore';
import { useTouchDoubleTap } from '@/hooks/useTouchDoubleTap';

type OrgRank = 'exec' | 'manager' | 'lead' | 'member';

const rankAvatarClasses: Record<OrgRank, string> = {
  exec:    'bg-red-500 dark:bg-red-700 text-white',
  manager: 'bg-purple-500 dark:bg-purple-700 text-white',
  lead:    'bg-cyan-500 dark:bg-cyan-700 text-white',
  member:  'bg-green-500 dark:bg-green-700 text-white',
};

const rankBorderClasses: Record<OrgRank, string> = {
  exec:    'border-red-400 dark:border-red-600',
  manager: 'border-purple-400 dark:border-purple-600',
  lead:    'border-cyan-400 dark:border-cyan-600',
  member:  'border-green-400 dark:border-green-600',
};

function inferRank(title: string): OrgRank {
  const t = title.toLowerCase();
  if (t.includes('ceo') || t.includes('cto') || t.includes('coo') || t.includes('exec') || t.includes('chief') || t.includes('president') || t.includes('vp')) return 'exec';
  if (t.includes('manager') || t.includes('director') || t.includes('head')) return 'manager';
  if (t.includes('lead') || t.includes('senior') || t.includes('principal')) return 'lead';
  return 'member';
}

function parseOrgText(raw: string): { name: string | null; title: string; department: string } {
  const lines = raw.split('\n').map((l) => l.trim()).filter(Boolean);
  return {
    name:       lines[0] ?? null,
    title:      lines[1] ?? '',
    department: lines[2] ?? '',
  };
}

export function useOrgProfileNode({
  id,
  data,
}: {
  id: string;
  data: CanvasNode['data'];
}) {
  const { t } = useTranslation('canvas');
  const [isEditing, setIsEditing] = useState(false);
  const [draftText, setDraftText] = useState(data.text ?? '');
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const { updateNode } = useCanvasActions();

  const { name: parsedName, title, department } = useMemo(
    () => parseOrgText(data.text ?? ''),
    [data.text]
  );

  const name = parsedName ?? t('nodes.orgDefaultMember');
  const rank = useMemo(() => inferRank(title), [title]);
  const initial = name.charAt(0).toUpperCase() || '?';
  const avatarClass = rankAvatarClasses[rank] ?? rankAvatarClasses.member;
  const borderClass = rankBorderClasses[rank] ?? rankBorderClasses.member;

  useEffect(() => {
    if (!isEditing) {
      setDraftText(data.text ?? '');
    }
  }, [data.text, isEditing]);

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
    (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
      if (e.key === 'Escape') {
        setIsEditing(false);
        setDraftText(data.text ?? '');
      }
      if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) {
        e.preventDefault();
        commitEdit();
      }
      e.stopPropagation();
    },
    [data.text, commitEdit]
  );

  return {
    t,
    isEditing,
    draftText,
    setDraftText,
    textareaRef,
    parsedName,
    name,
    title,
    department,
    rank,
    initial,
    avatarClass,
    borderClass,
    handleDoubleClick,
    handleDoubleTap,
    handleBlur,
    handleKeyDown,
  };
}
