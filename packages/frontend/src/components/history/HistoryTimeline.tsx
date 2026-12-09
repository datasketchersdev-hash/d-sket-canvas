/**
 * HistoryTimeline — Visual timeline bar for version history (#1058)
 *
 * Shows a vertical timeline with density indicators per day.
 * Each day shows a dot (sized by change count) + connecting line.
 * Clicking a day expands/scrolls to that date group in HistoryBrowser.
 */

import { memo, useMemo } from 'react';
import { cn } from '@/lib/utils';
import type { HistoryEntry } from '@/types/history';

interface HistoryTimelineProps {
  entries: HistoryEntry[];
  currentVersion: number;
  expandedDates: Set<string>;
  onDateClick: (dateKey: string) => void;
}

interface DayBucket {
  dateKey: string;
  label: string;
  count: number;
  hasCurrentVersion: boolean;
}

function formatShortDate(dateStr: string): string {
  const d = new Date(dateStr);
  const now = new Date();
  const diffMs = now.getTime() - d.getTime();
  const diffDays = Math.floor(diffMs / (1000 * 60 * 60 * 24));

  if (diffDays === 0) return 'Today';
  if (diffDays === 1) return 'Yesterday';
  if (diffDays < 7) return d.toLocaleDateString(undefined, { weekday: 'short' });
  return d.toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
}

export const HistoryTimeline = memo(function HistoryTimeline({
  entries,
  currentVersion,
  expandedDates,
  onDateClick,
}: HistoryTimelineProps) {
  const buckets = useMemo<DayBucket[]>(() => {
    const map = new Map<string, { count: number; hasCurrent: boolean }>();

    for (const entry of entries) {
      const date = new Date(entry.timestamp);
      const key = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
      const existing = map.get(key) ?? { count: 0, hasCurrent: false };
      existing.count += 1;
      if (entry.canvasVersion === currentVersion) existing.hasCurrent = true;
      map.set(key, existing);
    }

    return Array.from(map.entries())
      .sort(([a], [b]) => b.localeCompare(a)) // newest first
      .map(([key, { count, hasCurrent }]) => ({
        dateKey: key,
        label: formatShortDate(key),
        count,
        hasCurrentVersion: hasCurrent,
      }));
  }, [entries, currentVersion]);

  if (buckets.length === 0) return null;

  const maxCount = Math.max(...buckets.map((b) => b.count));

  return (
    <div className="flex flex-col items-center py-2 px-1 shrink-0" aria-label="History timeline">
      {buckets.map((bucket, i) => {
        const isExpanded = expandedDates.has(bucket.dateKey);
        // Dot size: min 8px, max 16px, scaled by count
        const dotSize = Math.max(8, Math.min(16, 8 + (bucket.count / maxCount) * 8));

        return (
          <div key={bucket.dateKey} className="flex flex-col items-center">
            {/* Connector line (except first) */}
            {i > 0 && <div className="w-px h-4 bg-[var(--color-border)]" />}

            {/* Day dot */}
            <button
              onClick={() => onDateClick(bucket.dateKey)}
              className={cn(
                'rounded-full transition-all flex items-center justify-center',
                'hover:ring-2 hover:ring-primary/30',
                bucket.hasCurrentVersion
                  ? 'bg-[var(--color-primary)] ring-2 ring-primary/20'
                  : isExpanded
                    ? 'bg-[var(--color-text-secondary)]'
                    : 'bg-[var(--color-border)]',
              )}
              style={{ width: dotSize, height: dotSize }}
              title={`${bucket.label} — ${bucket.count} change${bucket.count !== 1 ? 's' : ''}`}
              aria-label={`${bucket.label}: ${bucket.count} changes`}
            />

            {/* Label */}
            <span className="text-[9px] text-[var(--color-text-tertiary)] mt-0.5 whitespace-nowrap">
              {bucket.label}
            </span>
          </div>
        );
      })}
    </div>
  );
});
