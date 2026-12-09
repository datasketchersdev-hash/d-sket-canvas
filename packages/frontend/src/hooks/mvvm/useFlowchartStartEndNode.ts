import { useTranslation } from 'react-i18next';

import type { CanvasNode } from '@/types';
import { useNodeInlineEdit } from '@/hooks/useNodeInlineEdit';

export function useFlowchartStartEndNode({
  id,
  data,
  type,
}: {
  id: string;
  data: CanvasNode['data'];
  type?: string;
}) {
  const { t } = useTranslation('canvas');

  const role =
    (data as { flowchartRole?: 'start' | 'end' }).flowchartRole ??
    (type === 'flowchart-end' ? 'end' : 'start');

  const isStart = role === 'start';

  const inline = useNodeInlineEdit<HTMLInputElement>({
    id,
    data,
    enterBehavior: 'blur', // Enter → editor blur로 commit 트리거
  });

  const colorClass = isStart
    ? 'bg-green-100 border-green-400 text-green-900 dark:bg-green-900/30 dark:border-green-500 dark:text-green-100'
    : 'bg-red-100 border-red-400 text-red-900 dark:bg-red-900/30 dark:border-red-500 dark:text-red-100';

  const label = data.text || (isStart ? t('nodes.flowchartDefaultStart') : t('nodes.flowchartDefaultEnd'));

  return {
    t,
    role,
    isStart,
    isEditing: inline.isEditing,
    setIsEditing: inline.setIsEditing,
    text: inline.text,
    setText: inline.setText,
    inputRef: inline.editorRef,
    handleBlur: inline.handleBlur,
    handleKeyDown: inline.handleKeyDown,
    handleDoubleTap: inline.handleDoubleTap,
    colorClass,
    label,
  };
}
