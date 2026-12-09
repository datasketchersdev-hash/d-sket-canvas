/**
 * History pure filter helpers — historyStore에서 분리.
 *
 * undoStack + serverHistory를 합친 timeline에 대해 user/type/date 필터링 적용.
 * 모두 pure function이라 단위 테스트하기 쉽다. Store action들은 이 헬퍼를 호출한다.
 *
 * EPIC #1312 C / #1315 C-2.
 */

import type { HistoryEntry, HistoryOperationType } from '@/types/history';

/** 같은 사용자가 만든 entry만 */
export function filterHistoryByUser(
  entries: HistoryEntry[],
  userId: string,
): HistoryEntry[] {
  return entries.filter((entry) => entry.userId === userId);
}

/** 특정 operation type만 */
export function filterHistoryByType(
  entries: HistoryEntry[],
  type: HistoryOperationType,
): HistoryEntry[] {
  return entries.filter((entry) => entry.type === type);
}

/** 날짜 범위 [startDate, endDate] (포함) */
export function filterHistoryByDateRange(
  entries: HistoryEntry[],
  startDate: Date,
  endDate: Date,
): HistoryEntry[] {
  const startTime = startDate.getTime();
  const endTime = endDate.getTime();
  return entries.filter(
    (entry) => entry.timestamp >= startTime && entry.timestamp <= endTime,
  );
}

/** undo + server timeline 결합 (중복 제거 안 함 — 호출처에서 알아서) */
export function combineHistoryTimeline(
  undoStack: HistoryEntry[],
  serverHistory: HistoryEntry[],
): HistoryEntry[] {
  return [...undoStack, ...serverHistory];
}
