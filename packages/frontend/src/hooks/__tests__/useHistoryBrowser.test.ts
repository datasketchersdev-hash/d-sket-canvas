/**
 * useHistoryBrowser Unit Tests — #1155-4 MVVM TDD
 *
 * 검증 목록:
 * 1. isOpen=false → fetchHistory 미호출
 * 2. isOpen=true → fetchHistory 호출
 * 3. filters.searchQuery 적용 — description/userName 매칭
 * 4. filters.userId 적용
 * 5. filters.types 적용
 * 6. clearFilters → 모든 필터 초기화
 * 7. hasActiveFilters — 필터 활성 시 true
 * 8. toggleDateExpanded — 날짜 토글
 * 9. handleRestore — restoreToVersion 호출 + onClose
 * 10. handlePreview — previewVersion 설정
 * 11. flatItems — header + entry 구조 (확장 날짜만 entries 포함)
 * 12. uniqueUsers — combinedHistory에서 중복 없이 추출
 * 13. handleRefresh — fetchHistory 재호출
 * 14. handleRetryError — clearHistoryLoadError + fetchHistory
 * 15. setSearchQuery / setUserId / setTypeFilter 개별 업데이트
 */

import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderHook, waitFor } from '@testing-library/react';
import { act } from 'react';
import type { HistoryEntry } from '@/types/history';

// ── Mocks ────────────────────────────────────────────────────────────────────

const mockFetchHistory = vi.fn().mockResolvedValue(undefined);
const mockFetchMoreHistory = vi.fn();
const mockRestoreToVersion = vi.fn().mockResolvedValue(undefined);
const mockClearHistoryLoadError = vi.fn();

let mockCombinedHistory: HistoryEntry[] = [];
let mockCurrentVersion = 5;
let mockIsLoading = false;
let mockHasMore = false;
let mockHistoryLoadError: string | null = null;

vi.mock('@/store/historyStore', () => ({
  useHistoryStore: vi.fn(() => ({
    fetchHistory: mockFetchHistory,
    fetchMoreHistory: mockFetchMoreHistory,
    restoreToVersion: mockRestoreToVersion,
    clearHistoryLoadError: mockClearHistoryLoadError,
    currentVersion: mockCurrentVersion,
  })),
  useCombinedHistory: vi.fn(() => mockCombinedHistory),
  useIsLoadingHistory: vi.fn(() => mockIsLoading),
  useHasMoreHistory: vi.fn(() => mockHasMore),
  useHistoryLoadError: vi.fn(() => mockHistoryLoadError),
}));

vi.mock('@/lib/logger', () => ({
  logger: { error: vi.fn() },
}));

vi.mock('@/lib/utils/dateGroup', () => ({
  groupByDate: vi.fn((entries: HistoryEntry[]) => {
    // Simple grouping by date prefix of timestamp
    const map = new Map<string, HistoryEntry[]>();
    for (const e of entries) {
      const key = new Date(e.timestamp).toISOString().slice(0, 10);
      if (!map.has(key)) map.set(key, []);
      map.get(key)!.push(e);
    }
    return map;
  }),
  formatDateLabel: vi.fn((key: string) => key),
}));

// ── Import after mocks ───────────────────────────────────────────────────────

import { useHistoryBrowser } from '../useHistoryBrowser';
import {
  useHistoryStore,
  useCombinedHistory,
  useIsLoadingHistory,
  useHasMoreHistory,
  useHistoryLoadError,
} from '@/store/historyStore';

// ── Helpers ──────────────────────────────────────────────────────────────────

function makeEntry(overrides: Partial<HistoryEntry> = {}): HistoryEntry {
  return {
    id: 'entry-1',
    canvasVersion: 1,
    type: 'node:create',
    description: 'Added a node',
    userId: 'user-1',
    userName: 'Alice',
    timestamp: Date.now(),
    ...overrides,
  } as HistoryEntry;
}

function setStore(opts: {
  history?: HistoryEntry[];
  currentVersion?: number;
  isLoading?: boolean;
  hasMore?: boolean;
  loadError?: string | null;
}) {
  if (opts.history !== undefined) mockCombinedHistory = opts.history;
  if (opts.currentVersion !== undefined) mockCurrentVersion = opts.currentVersion;
  if (opts.isLoading !== undefined) mockIsLoading = opts.isLoading;
  if (opts.hasMore !== undefined) mockHasMore = opts.hasMore;
  if (opts.loadError !== undefined) mockHistoryLoadError = opts.loadError;

  (useHistoryStore as ReturnType<typeof vi.fn>).mockReturnValue({
    fetchHistory: mockFetchHistory,
    fetchMoreHistory: mockFetchMoreHistory,
    restoreToVersion: mockRestoreToVersion,
    clearHistoryLoadError: mockClearHistoryLoadError,
    currentVersion: mockCurrentVersion,
  });
  (useCombinedHistory as ReturnType<typeof vi.fn>).mockReturnValue(mockCombinedHistory);
  (useIsLoadingHistory as ReturnType<typeof vi.fn>).mockReturnValue(mockIsLoading);
  (useHasMoreHistory as ReturnType<typeof vi.fn>).mockReturnValue(mockHasMore);
  (useHistoryLoadError as ReturnType<typeof vi.fn>).mockReturnValue(mockHistoryLoadError);
}

const CANVAS_ID = 'canvas-123';
const mockOnClose = vi.fn();

// ── Tests ────────────────────────────────────────────────────────────────────

describe('useHistoryBrowser', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockCombinedHistory = [];
    mockCurrentVersion = 5;
    mockIsLoading = false;
    mockHasMore = false;
    mockHistoryLoadError = null;
    setStore({});
  });

  it('1. isOpen=false → fetchHistory 미호출', () => {
    renderHook(() =>
      useHistoryBrowser({ canvasId: CANVAS_ID, isOpen: false, onClose: mockOnClose })
    );
    expect(mockFetchHistory).not.toHaveBeenCalled();
  });

  it('2. isOpen=true → fetchHistory(canvasId, 1) 호출', async () => {
    renderHook(() =>
      useHistoryBrowser({ canvasId: CANVAS_ID, isOpen: true, onClose: mockOnClose })
    );
    await waitFor(() => {
      expect(mockFetchHistory).toHaveBeenCalledWith(CANVAS_ID, 1);
    });
  });

  it('3. filters.searchQuery — description 매칭', () => {
    setStore({ history: [
      makeEntry({ id: 'e1', description: 'Added a node', userName: 'Alice' }),
      makeEntry({ id: 'e2', description: 'Deleted edge', userName: 'Bob' }),
    ]});
    const { result } = renderHook(() =>
      useHistoryBrowser({ canvasId: CANVAS_ID, isOpen: true, onClose: mockOnClose })
    );
    act(() => { result.current.setSearchQuery('deleted'); });
    expect(result.current.filteredHistory).toHaveLength(1);
    expect(result.current.filteredHistory[0]?.id).toBe('e2');
  });

  it('3b. filters.searchQuery — userName 매칭', () => {
    setStore({ history: [
      makeEntry({ id: 'e1', userName: 'Alice' }),
      makeEntry({ id: 'e2', userName: 'Bob' }),
    ]});
    const { result } = renderHook(() =>
      useHistoryBrowser({ canvasId: CANVAS_ID, isOpen: true, onClose: mockOnClose })
    );
    act(() => { result.current.setSearchQuery('alice'); });
    expect(result.current.filteredHistory).toHaveLength(1);
    expect(result.current.filteredHistory[0]?.id).toBe('e1');
  });

  it('4. filters.userId 적용', () => {
    setStore({ history: [
      makeEntry({ id: 'e1', userId: 'user-1' }),
      makeEntry({ id: 'e2', userId: 'user-2' }),
    ]});
    const { result } = renderHook(() =>
      useHistoryBrowser({ canvasId: CANVAS_ID, isOpen: true, onClose: mockOnClose })
    );
    act(() => { result.current.setUserId('user-1'); });
    expect(result.current.filteredHistory).toHaveLength(1);
    expect(result.current.filteredHistory[0]?.userId).toBe('user-1');
  });

  it('5. filters.types 적용', () => {
    setStore({ history: [
      makeEntry({ id: 'e1', type: 'node:create' }),
      makeEntry({ id: 'e2', type: 'edge:delete' }),
    ]});
    const { result } = renderHook(() =>
      useHistoryBrowser({ canvasId: CANVAS_ID, isOpen: true, onClose: mockOnClose })
    );
    act(() => { result.current.toggleTypeFilter('node:create'); });
    expect(result.current.filteredHistory).toHaveLength(1);
    expect(result.current.filteredHistory[0]?.type).toBe('node:create');
  });

  it('6. clearFilters → 모든 필터 초기화', () => {
    const { result } = renderHook(() =>
      useHistoryBrowser({ canvasId: CANVAS_ID, isOpen: true, onClose: mockOnClose })
    );
    act(() => {
      result.current.setSearchQuery('test');
      result.current.setUserId('user-1');
      result.current.toggleTypeFilter('node:create');
    });
    act(() => { result.current.clearFilters(); });
    expect(result.current.filters.searchQuery).toBe('');
    expect(result.current.filters.userId).toBeNull();
    expect(result.current.filters.types).toHaveLength(0);
  });

  it('7. hasActiveFilters — 필터 활성 시 true', () => {
    const { result } = renderHook(() =>
      useHistoryBrowser({ canvasId: CANVAS_ID, isOpen: true, onClose: mockOnClose })
    );
    expect(result.current.hasActiveFilters).toBe(false);
    act(() => { result.current.setSearchQuery('x'); });
    expect(result.current.hasActiveFilters).toBe(true);
    act(() => { result.current.clearFilters(); });
    expect(result.current.hasActiveFilters).toBe(false);
  });

  it('8. toggleDateExpanded — 날짜 토글 on/off', () => {
    const { result } = renderHook(() =>
      useHistoryBrowser({ canvasId: CANVAS_ID, isOpen: true, onClose: mockOnClose })
    );
    expect(result.current.expandedDates.has('2024-01-01')).toBe(false);
    act(() => { result.current.toggleDateExpanded('2024-01-01'); });
    expect(result.current.expandedDates.has('2024-01-01')).toBe(true);
    act(() => { result.current.toggleDateExpanded('2024-01-01'); });
    expect(result.current.expandedDates.has('2024-01-01')).toBe(false);
  });

  it('9. handleRestore — restoreToVersion 호출 + onClose', async () => {
    const { result } = renderHook(() =>
      useHistoryBrowser({ canvasId: CANVAS_ID, isOpen: true, onClose: mockOnClose })
    );
    await act(async () => { await result.current.handleRestore(3); });
    expect(mockRestoreToVersion).toHaveBeenCalledWith(CANVAS_ID, 3);
    expect(mockOnClose).toHaveBeenCalled();
  });

  it('10. handlePreview — previewVersion 설정', () => {
    const { result } = renderHook(() =>
      useHistoryBrowser({ canvasId: CANVAS_ID, isOpen: true, onClose: mockOnClose })
    );
    expect(result.current.previewVersion).toBeNull();
    act(() => { result.current.handlePreview(7); });
    expect(result.current.previewVersion).toBe(7);
    act(() => { result.current.setPreviewVersion(null); });
    expect(result.current.previewVersion).toBeNull();
  });

  it('11. flatItems — 확장 날짜만 entries 포함', () => {
    const ts = new Date('2024-01-15T10:00:00Z').getTime();
    setStore({ history: [
      makeEntry({ id: 'e1', timestamp: ts }),
      makeEntry({ id: 'e2', timestamp: ts + 1000 }),
    ]});
    const { result } = renderHook(() =>
      useHistoryBrowser({ canvasId: CANVAS_ID, isOpen: true, onClose: mockOnClose })
    );
    // Only header visible (not expanded yet — auto-expand fires on first dateKeys[0])
    const headers = result.current.flatItems.filter((i) => i.kind === 'header');
    expect(headers).toHaveLength(1);
  });

  it('11b. flatItems — 확장 시 entries 포함', () => {
    const ts = new Date('2024-01-15T10:00:00Z').getTime();
    setStore({ history: [
      makeEntry({ id: 'e1', timestamp: ts }),
      makeEntry({ id: 'e2', timestamp: ts + 1000 }),
    ]});
    const { result } = renderHook(() =>
      useHistoryBrowser({ canvasId: CANVAS_ID, isOpen: true, onClose: mockOnClose })
    );
    const dateKey = '2024-01-15';
    act(() => {
      result.current.toggleDateExpanded(dateKey);
      result.current.toggleDateExpanded(dateKey); // collapse first
      result.current.toggleDateExpanded(dateKey); // expand again
    });
    const entries = result.current.flatItems.filter((i) => i.kind === 'entry');
    expect(entries).toHaveLength(2);
  });

  it('12. uniqueUsers — 중복 없이 추출', () => {
    setStore({ history: [
      makeEntry({ userId: 'u1', userName: 'Alice' }),
      makeEntry({ userId: 'u1', userName: 'Alice' }),
      makeEntry({ userId: 'u2', userName: 'Bob' }),
    ]});
    const { result } = renderHook(() =>
      useHistoryBrowser({ canvasId: CANVAS_ID, isOpen: true, onClose: mockOnClose })
    );
    expect(result.current.uniqueUsers).toHaveLength(2);
    expect(result.current.uniqueUsers.map((u) => u.id)).toContain('u1');
    expect(result.current.uniqueUsers.map((u) => u.id)).toContain('u2');
  });

  it('13. handleRefresh — fetchHistory(canvasId, 1) 재호출', async () => {
    renderHook(() =>
      useHistoryBrowser({ canvasId: CANVAS_ID, isOpen: true, onClose: mockOnClose })
    );
    await waitFor(() => expect(mockFetchHistory).toHaveBeenCalledTimes(1));
    const { result } = renderHook(() =>
      useHistoryBrowser({ canvasId: CANVAS_ID, isOpen: true, onClose: mockOnClose })
    );
    act(() => { result.current.handleRefresh(); });
    expect(mockFetchHistory).toHaveBeenCalledWith(CANVAS_ID, 1);
  });

  it('14. handleRetryError — clearHistoryLoadError + fetchHistory', () => {
    const { result } = renderHook(() =>
      useHistoryBrowser({ canvasId: CANVAS_ID, isOpen: true, onClose: mockOnClose })
    );
    act(() => { result.current.handleRetryError(); });
    expect(mockClearHistoryLoadError).toHaveBeenCalled();
    expect(mockFetchHistory).toHaveBeenCalledWith(CANVAS_ID, 1);
  });

  it('15. setSearchQuery/setUserId/toggleTypeFilter 개별 업데이트', () => {
    const { result } = renderHook(() =>
      useHistoryBrowser({ canvasId: CANVAS_ID, isOpen: true, onClose: mockOnClose })
    );
    act(() => { result.current.setSearchQuery('hello'); });
    expect(result.current.filters.searchQuery).toBe('hello');

    act(() => { result.current.setUserId('u99'); });
    expect(result.current.filters.userId).toBe('u99');

    act(() => { result.current.toggleTypeFilter('edge:delete'); });
    expect(result.current.filters.types).toContain('edge:delete');

    act(() => { result.current.toggleTypeFilter('edge:delete'); });
    expect(result.current.filters.types).not.toContain('edge:delete');
  });
});
