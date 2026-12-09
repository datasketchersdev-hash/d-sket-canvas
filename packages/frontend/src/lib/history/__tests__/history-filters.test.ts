/**
 * history-filters Tests — EPIC #1312 C-2
 */
import { describe, it, expect } from 'vitest';
import {
  filterHistoryByUser,
  filterHistoryByType,
  filterHistoryByDateRange,
  combineHistoryTimeline,
} from '../history-filters';
import type { HistoryEntry } from '@/types/history';

function entry(
  id: string,
  userId: string,
  type: HistoryEntry['type'],
  timestamp: number,
): HistoryEntry {
  return {
    id,
    userId,
    type,
    timestamp,
    canvasVersion: 1,
    description: `entry-${id}`,
  } as HistoryEntry;
}

const undoStack: HistoryEntry[] = [
  entry('u1', 'alice', 'create' as HistoryEntry['type'], 1_000),
  entry('u2', 'bob', 'update' as HistoryEntry['type'], 2_000),
];
const serverHistory: HistoryEntry[] = [
  entry('s1', 'alice', 'update' as HistoryEntry['type'], 3_000),
  entry('s2', 'carol', 'delete' as HistoryEntry['type'], 4_000),
];

describe('combineHistoryTimeline', () => {
  it('undo + server를 순서대로 결합', () => {
    const combined = combineHistoryTimeline(undoStack, serverHistory);
    expect(combined.map((e) => e.id)).toEqual(['u1', 'u2', 's1', 's2']);
  });
});

describe('filterHistoryByUser', () => {
  it('alice만 추출', () => {
    const combined = combineHistoryTimeline(undoStack, serverHistory);
    expect(filterHistoryByUser(combined, 'alice').map((e) => e.id)).toEqual(['u1', 's1']);
  });
  it('없는 user → 빈 배열', () => {
    expect(filterHistoryByUser(undoStack, 'nobody')).toEqual([]);
  });
});

describe('filterHistoryByType', () => {
  it('update type만 추출', () => {
    const combined = combineHistoryTimeline(undoStack, serverHistory);
    expect(filterHistoryByType(combined, 'update' as HistoryEntry['type']).map((e) => e.id))
      .toEqual(['u2', 's1']);
  });
});

describe('filterHistoryByDateRange', () => {
  it('범위 안 entries만 (포함)', () => {
    const combined = combineHistoryTimeline(undoStack, serverHistory);
    const r = filterHistoryByDateRange(combined, new Date(2_000), new Date(3_000));
    expect(r.map((e) => e.id)).toEqual(['u2', 's1']);
  });
  it('빈 범위 (start > end) → 빈 배열', () => {
    const combined = combineHistoryTimeline(undoStack, serverHistory);
    expect(filterHistoryByDateRange(combined, new Date(5_000), new Date(6_000))).toEqual([]);
  });
});
