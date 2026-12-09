/**
 * useSequenceParticipantNode — ViewModel for SequenceParticipantNode (#1232)
 *
 * Extracts inline editing state, effects, handlers, and derived color values
 * from SequenceParticipantNode.
 */
import { useState, useRef, useEffect, useCallback } from 'react';
import { useTranslation } from 'react-i18next';

import type { CanvasNode } from '@/types';
import { useCanvasActions } from '@/store/canvasStore';
import { useTouchDoubleTap } from '@/hooks/useTouchDoubleTap';

type ParticipantType = 'actor' | 'service' | 'database' | 'external';

const typeColorClasses: Record<ParticipantType, string> = {
  actor:    'border-cyan-400 bg-cyan-50 text-cyan-900 dark:bg-cyan-900/30 dark:border-cyan-500 dark:text-cyan-100',
  service:  'border-purple-400 bg-purple-50 text-purple-900 dark:bg-purple-900/30 dark:border-purple-500 dark:text-purple-100',
  database: 'border-green-400 bg-green-50 text-green-900 dark:bg-green-900/30 dark:border-green-500 dark:text-green-100',
  external: 'border-slate-400 bg-slate-50 text-slate-900 dark:bg-slate-800/50 dark:border-slate-500 dark:text-slate-100',
};

const typeLifelineTailwindClasses: Record<ParticipantType, string> = {
  actor:    'text-cyan-300 dark:text-cyan-700',
  service:  'text-purple-300 dark:text-purple-700',
  database: 'text-green-300 dark:text-green-700',
  external: 'text-slate-400 dark:text-slate-600',
};

export interface UseSequenceParticipantNodeOptions {
  id: string;
  data: CanvasNode['data'];
}

export function useSequenceParticipantNode({ id, data }: UseSequenceParticipantNodeOptions) {
  const { t } = useTranslation('canvas');
  const participantType: ParticipantType =
    (data as { participantType?: ParticipantType }).participantType ?? 'actor';

  const [isEditing, setIsEditing] = useState(false);
  const [text, setText] = useState(data.text ?? '');
  const inputRef = useRef<HTMLInputElement>(null);
  const { updateNode } = useCanvasActions();

  useEffect(() => {
    setText(data.text ?? '');
  }, [data.text]);

  useEffect(() => {
    if (isEditing && inputRef.current) {
      inputRef.current.focus();
      inputRef.current.select();
    }
  }, [isEditing]);

  const handleBlur = useCallback(() => {
    setIsEditing(false);
    if (text !== data.text) {
      updateNode(id, { data: { ...data, text } });
    }
  }, [id, data, text, updateNode]);

  const handleKeyDown = useCallback(
    (e: React.KeyboardEvent) => {
      if (e.key === 'Escape') {
        setIsEditing(false);
        setText(data.text ?? '');
      }
      if (e.key === 'Enter') {
        e.preventDefault();
        inputRef.current?.blur();
      }
      e.stopPropagation();
    },
    [data.text],
  );

  const handleDoubleTap = useTouchDoubleTap(() => setIsEditing(true));

  const boxColor = typeColorClasses[participantType] ?? typeColorClasses.actor;
  const lifelineTailwind = typeLifelineTailwindClasses[participantType] ?? typeLifelineTailwindClasses.actor;

  return {
    t,
    participantType,
    isEditing,
    setIsEditing,
    text,
    setText,
    inputRef,
    handleBlur,
    handleKeyDown,
    handleDoubleTap,
    boxColor,
    lifelineTailwind,
  };
}
