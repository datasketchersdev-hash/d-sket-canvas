/**
 * Date grouping utilities for list views
 */

import { formatDate } from '@/lib/utils';

/**
 * Group an array of items by date using a specified date key.
 * Returns a Map keyed by 'YYYY-MM-DD' strings.
 */
export function groupByDate<T>(
  items: T[],
  dateKey: keyof T
): Map<string, T[]> {
  const groups = new Map<string, T[]>();
  for (const item of items) {
    const rawDate = item[dateKey] as string | undefined;
    if (!rawDate) continue;
    const date = new Date(rawDate);
    const dateParts = date.toISOString().split('T');
    const key = dateParts[0] ?? date.toDateString(); // YYYY-MM-DD
    const existing = groups.get(key) ?? [];
    existing.push(item);
    groups.set(key, existing);
  }
  return groups;
}

/**
 * Format a YYYY-MM-DD date key for human-readable display.
 * Uses i18n translation function if provided.
 */
export function formatDateLabel(
  dateKey: string,
  t?: (key: string) => string
): string {
  const date = new Date(dateKey);
  const today = new Date();
  const yesterday = new Date(today);
  yesterday.setDate(yesterday.getDate() - 1);

  if (date.toDateString() === today.toDateString()) {
    return t?.('history.today') ?? 'Today';
  }
  if (date.toDateString() === yesterday.toDateString()) {
    return t?.('history.yesterday') ?? 'Yesterday';
  }
  return formatDate(date);
}
