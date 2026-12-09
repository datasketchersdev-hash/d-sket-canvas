/**
 * MentionBadge — #1147
 *
 * Overlaid badge shown on nodes that have meeting mentions.
 * - Badge: circle with mention count, top-right corner
 * - Hover: tooltip with mentionSummary + mentions timeline
 *
 * Pure CSS tooltip (no Radix dep) — position is relative to badge.
 */

import { memo } from 'react';
import { Mic } from 'lucide-react';
import { cn } from '@/lib/utils';
import type { MentionEntry } from '@/types';
import { useMentionBadge } from '@/hooks/useMentionBadge';

// ── Component ─────────────────────────────────────────────────────────────────

interface MentionBadgeProps {
  mentionCount: number;
  mentionSummary?: string;
  mentions?: MentionEntry[];
}

export const MentionBadge = memo(function MentionBadge({
  mentionCount,
  mentionSummary,
  mentions,
}: MentionBadgeProps) {
  const {
    tooltipOpen,
    hasMentions,
    handleMouseEnter,
    handleMouseLeave,
    formatTimestamp,
  } = useMentionBadge({ mentionSummary, mentions });

  return (
    // nodrag prevents accidental drag when interacting with badge
    <div
      className="nodrag absolute -top-2 -right-2 z-10"
      onMouseEnter={handleMouseEnter}
      onMouseLeave={handleMouseLeave}
    >
      {/* Badge pill */}
      <div
        className={cn(
          'flex items-center gap-0.5 rounded-full px-1.5 py-0.5',
          'bg-primary-500 text-white shadow-sm',
          'text-[10px] font-bold leading-none select-none',
          hasMentions && 'cursor-default',
        )}
        aria-label={`${mentionCount} meeting mention${mentionCount !== 1 ? 's' : ''}`}
      >
        <Mic className="h-2.5 w-2.5 flex-shrink-0" />
        <span>{mentionCount}</span>
      </div>

      {/* Tooltip */}
      {tooltipOpen && (
        <div
          className={cn(
            'absolute top-full right-0 mt-1.5 z-50',
            'w-56 rounded-lg border border-[var(--color-border)]',
            'bg-[var(--color-surface)] shadow-xl',
            'pointer-events-none',
          )}
          role="tooltip"
        >
          {/* Arrow */}
          <div className="absolute -top-1.5 right-2 h-3 w-3 rotate-45 border-l border-t border-[var(--color-border)] bg-[var(--color-surface)]" />

          <div className="p-3">
            {/* Summary */}
            {mentionSummary && (
              <p className="text-xs text-[var(--color-text-primary)] leading-relaxed mb-2">
                {mentionSummary}
              </p>
            )}

            {/* Timeline snippets (max 3) */}
            {mentions && mentions.length > 0 && (
              <div className="space-y-1.5">
                <p className="text-[10px] font-semibold uppercase tracking-wide text-[var(--color-text-tertiary)]">
                  Mentions
                </p>
                {mentions.slice(0, 3).map((entry) => (
                  <div key={`${entry.round}-${entry.timestamp ?? entry.snippet.slice(0, 6)}`} className="flex gap-1.5">
                    <span className="inline-flex h-4 w-4 flex-shrink-0 items-center justify-center rounded-full bg-primary-100 text-[9px] font-bold text-primary-700 dark:bg-primary-900 dark:text-primary-300">
                      {entry.round}
                    </span>
                    <div className="min-w-0">
                      {entry.timestamp !== undefined && (
                        <span className="text-[9px] text-[var(--color-text-tertiary)]">
                          {formatTimestamp(entry.timestamp)}{' '}
                        </span>
                      )}
                      <span className="text-[10px] text-[var(--color-text-secondary)] line-clamp-2">
                        {entry.snippet}
                      </span>
                    </div>
                  </div>
                ))}
                {mentions.length > 3 && (
                  <p className="text-[10px] text-[var(--color-text-tertiary)] text-right">
                    +{mentions.length - 3} more
                  </p>
                )}
              </div>
            )}

            {/* Hint: click to open panel */}
            <p className="mt-2 text-[10px] text-[var(--color-text-tertiary)] italic">
              Click node to see full flow
            </p>
          </div>
        </div>
      )}
    </div>
  );
});
