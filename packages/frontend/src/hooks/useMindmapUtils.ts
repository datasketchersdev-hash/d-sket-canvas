/**
 * useMindmapUtils — #1259 MVVM ViewModel
 *
 * Mindmap 노드 공통 유틸 (색 팔레트, 색 인덱스 매핑, 이모지 분리, 레벨 타입)을
 * ViewModel 모듈로 통합. 순수 함수/상수는 모듈 레벨 export 로 유지하고,
 * View 가 hook 형태로 소비하고 싶을 때 useMindmapUtils() 를 사용한다.
 *
 * 기존 import 경로 (`./mindmapUtils`) 는 thin re-export 로 backward-compat 유지.
 */

import { useMemo } from 'react';

// ── 6-color palette (#80) ─────────────────────────────────────────────────────
export const COLORS = [
  'var(--color-indigo-700, #4F46E5)',
  'var(--color-emerald-600, #059669)',
  'var(--color-amber-600, #D97706)',
  'var(--color-red-600, #DC2626)',
  'var(--color-violet-700, #7C3AED)',
  'var(--color-cyan-600, #0891B2)',
];

/** Map a 1-based index (or string) to a stable color from the palette */
export function getColor(index?: string | number | null): string {
  if (index === undefined || index === null) return COLORS[0]!;
  const num = typeof index === 'string' ? parseInt(index, 10) : index;
  if (isNaN(num) || num < 1) return COLORS[0]!;
  return COLORS[(num - 1) % COLORS.length]!;
}

/** Extract emoji prefix from text */
export function splitEmoji(text: string): { emoji: string | null; rest: string } {
  const match = text.match(/^(\p{Emoji_Presentation}|\p{Emoji}\uFE0F)\s*/u);
  return match
    ? { emoji: match[0].trim(), rest: text.slice(match[0].length) }
    : { emoji: null, rest: text };
}

export type MindmapLevel = 'root' | 'branch' | 'leaf';

export interface UseMindmapUtilsResult {
  COLORS: string[];
  getColor: (index?: string | number | null) => string;
  splitEmoji: (text: string) => { emoji: string | null; rest: string };
}

/** Hook form — returns a stable object exposing the pure utilities */
export function useMindmapUtils(): UseMindmapUtilsResult {
  return useMemo(() => ({ COLORS, getColor, splitEmoji }), []);
}
