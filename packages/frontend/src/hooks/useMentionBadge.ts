/**
 * useMentionBadge — MentionBadge ViewModel 훅 (#1257)
 *
 * MVVM Phase 1: canvas/nodes/MentionBadge 비즈 로직을 View에서 분리.
 * - 상태: tooltipOpen
 * - 파생: hasMentions
 * - 핸들러: handleMouseEnter, handleMouseLeave
 * - 유틸: formatTimestamp
 */

import { useState, useCallback } from 'react';
import type { MentionEntry } from '@/types';

// ── helper (View 파일에서 이동) ───────────────────────────────────────────────

export function formatTimestamp(ms: number): string {
  const totalSec = Math.floor(ms / 1000);
  const m = Math.floor(totalSec / 60);
  const s = totalSec % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

// ── ViewModel interface ────────────────────────────────────────────────────────

export interface UseMentionBadgeParams {
  mentionSummary?: string;
  mentions?: MentionEntry[];
}

export interface UseMentionBadgeReturn {
  tooltipOpen: boolean;
  hasMentions: boolean;
  handleMouseEnter: () => void;
  handleMouseLeave: () => void;
  formatTimestamp: (ms: number) => string;
}

// ── hook ──────────────────────────────────────────────────────────────────────

export function useMentionBadge({
  mentionSummary,
  mentions,
}: UseMentionBadgeParams): UseMentionBadgeReturn {
  const [tooltipOpen, setTooltipOpen] = useState(false);

  const hasMentions = (mentions?.length ?? 0) > 0 || !!mentionSummary;

  const handleMouseEnter = useCallback(() => {
    if (hasMentions) setTooltipOpen(true);
  }, [hasMentions]);

  const handleMouseLeave = useCallback(() => {
    setTooltipOpen(false);
  }, []);

  return {
    tooltipOpen,
    hasMentions,
    handleMouseEnter,
    handleMouseLeave,
    formatTimestamp,
  };
}
