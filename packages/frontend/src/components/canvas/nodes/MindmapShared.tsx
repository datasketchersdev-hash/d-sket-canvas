/**
 * MindmapShared — MindmapNode 서브컴포넌트 공유 유틸리티 및 훅
 */

import type { CanvasNode } from '@/types';

/** #80: 6-color palette */
export const COLORS = [
  'var(--color-indigo-700, #4F46E5)',
  'var(--color-emerald-600, #059669)',
  'var(--color-amber-600, #D97706)',
  'var(--color-red-600, #DC2626)',
  'var(--color-violet-700, #7C3AED)',
  'var(--color-cyan-600, #0891B2)',
];

export function getColor(index?: string | number | null): string {
  if (index === undefined || index === null) return COLORS[0]!;
  const num = typeof index === 'string' ? parseInt(index, 10) : index;
  if (isNaN(num) || num < 1) return COLORS[0]!;
  return COLORS[(num - 1) % COLORS.length]!;
}

/** Extract emoji prefix from text */
export function splitEmoji(text: string): { emoji: string | null; rest: string } {
  const match = text.match(/^(\p{Emoji_Presentation}|\p{Emoji}\uFE0F)\s*/u);
  return match ? { emoji: match[0].trim(), rest: text.slice(match[0].length) } : { emoji: null, rest: text };
}

export type MindmapLevel = 'root' | 'branch' | 'leaf';

export interface MindmapNodeSharedProps {
  id: string;
  data: CanvasNode['data'];
  selected?: boolean;
  color: string;
  rawText: string;
  emoji: string | null;
  displayText: string;
  collapsed: boolean;
  isEditing: boolean;
  editText: string;
  setEditText: (v: string) => void;
  textareaRef: React.RefObject<HTMLTextAreaElement>;
  handleDoubleClick: () => void;
  handleDoubleTap: React.TouchEventHandler;
  handleBlur: () => void;
  handleKeyDown: (e: React.KeyboardEvent) => void;
  toggleCollapse: (e: React.MouseEvent) => void;
}

// Re-export hook from ViewModel file for backwards compatibility
export { useMindmapNode } from './useMindmapShared';
