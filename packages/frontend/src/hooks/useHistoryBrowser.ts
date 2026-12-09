/**
 * useHistoryBrowser — #1155-4 MVVM ViewModel
 *
 * HistoryBrowser 컴포넌트의 모든 비즈니스 로직 캡슐화:
 * - 히스토리 fetch (isOpen/canvasId 변경 시)
 * - 필터 상태 (searchQuery, userId, types) 및 파생 filteredHistory
 * - 날짜 그룹핑 + expandedDates 토글
 * - flatItems 계산 (VirtualList용 header+entry)
 * - uniqueUsers 파생
 * - handleRestore / handlePreview / handleRefresh / handleRetryError
 * - isRestoring / previewVersion 상태
 *
 * View(HistoryBrowser.tsx)는 이 훅 결과만 소비.
 */

import { useState, useCallback, useEffect, useMemo } from 'react';

import {
  useHistoryStore,
  useCombinedHistory,
  useIsLoadingHistory,
  useHasMoreHistory,
  useHistoryLoadError,
} from '@/store/historyStore';
import type { HistoryEntry, HistoryOperationType } from '@/types/history';
import { groupByDate } from '@/lib/utils/dateGroup';
import { logger } from '@/lib/logger';

// ── Constants (shared with View for item sizing) ──────────────────────────────

export const HEADER_HEIGHT = 40;
export const ENTRY_HEIGHT = 56;

// ── Types ─────────────────────────────────────────────────────────────────────

export interface FilterOptions {
  userId: string | null;
  types: HistoryOperationType[];
  searchQuery: string;
}

/**
 * Flat list item for virtualization — either a date header or a history entry
 */
export type FlatItem =
  | { kind: 'header'; dateKey: string; count: number }
  | { kind: 'entry'; entry: HistoryEntry };

export interface UseHistoryBrowserOptions {
  canvasId: string;
  isOpen: boolean;
  onClose: () => void;
}

export interface UseHistoryBrowserResult {
  // Store-derived state
  combinedHistory: HistoryEntry[];
  isLoading: boolean;
  hasMore: boolean;
  historyLoadError: string | null;
  currentVersion: number;

  // Filters
  filters: FilterOptions;
  setSearchQuery: (q: string) => void;
  setUserId: (id: string | null) => void;
  toggleTypeFilter: (type: HistoryOperationType) => void;
  clearFilters: () => void;
  hasActiveFilters: boolean;

  // UI state
  showFilters: boolean;
  setShowFilters: (v: boolean) => void;
  expandedDates: Set<string>;
  toggleDateExpanded: (dateKey: string) => void;
  previewVersion: number | null;
  setPreviewVersion: (v: number | null) => void;
  isRestoring: boolean;

  // Derived
  filteredHistory: HistoryEntry[];
  uniqueUsers: { id: string; name: string }[];
  flatItems: FlatItem[];
  listHeight: number;
  setListHeight: (h: number) => void;

  // Handlers
  handleRestore: (version: number) => Promise<void>;
  handlePreview: (version: number) => void;
  handleRefresh: () => void;
  handleRetryError: () => void;
  handleVirtualScroll: (scrollTop: number) => void;
  handleNativeScroll: (scrollTop: number, scrollHeight: number, clientHeight: number) => void;

  // Item helpers (stable refs for VirtualList)
  getItemHeight: (item: FlatItem) => number;
  getItemKey: (item: FlatItem) => string;
}

// ── Hook ──────────────────────────────────────────────────────────────────────

export function useHistoryBrowser({
  canvasId,
  isOpen,
  onClose,
}: UseHistoryBrowserOptions): UseHistoryBrowserResult {
  const {
    fetchHistory,
    fetchMoreHistory,
    restoreToVersion,
    clearHistoryLoadError,
    currentVersion,
  } = useHistoryStore();

  const combinedHistory = useCombinedHistory();
  const isLoading = useIsLoadingHistory();
  const hasMore = useHasMoreHistory();
  const historyLoadError = useHistoryLoadError();

  // ── Local state ───────────────────────────────────────────────────────────

  const [filters, setFilters] = useState<FilterOptions>({
    userId: null,
    types: [],
    searchQuery: '',
  });
  const [showFilters, setShowFilters] = useState(false);
  const [expandedDates, setExpandedDates] = useState<Set<string>>(new Set());
  const [previewVersion, setPreviewVersion] = useState<number | null>(null);
  const [isRestoring, setIsRestoring] = useState(false);
  const [listHeight, setListHeight] = useState(400);

  // ── Fetch on open ─────────────────────────────────────────────────────────

  useEffect(() => {
    let isMounted = true;
    if (isOpen && canvasId) {
      fetchHistory(canvasId, 1).catch((err) => {
        if (isMounted) logger.error('Failed to fetch history:', err);
      });
    }
    return () => { isMounted = false; };
  }, [isOpen, canvasId, fetchHistory]);

  // ── Filter mutations ──────────────────────────────────────────────────────

  const setSearchQuery = useCallback((q: string) => {
    setFilters((prev) => ({ ...prev, searchQuery: q }));
  }, []);

  const setUserId = useCallback((id: string | null) => {
    setFilters((prev) => ({ ...prev, userId: id }));
  }, []);

  const toggleTypeFilter = useCallback((type: HistoryOperationType) => {
    setFilters((prev) => ({
      ...prev,
      types: prev.types.includes(type)
        ? prev.types.filter((t) => t !== type)
        : [...prev.types, type],
    }));
  }, []);

  const clearFilters = useCallback(() => {
    setFilters({ userId: null, types: [], searchQuery: '' });
  }, []);

  const hasActiveFilters =
    filters.userId !== null ||
    filters.types.length > 0 ||
    filters.searchQuery !== '';

  // ── Derived: filteredHistory ──────────────────────────────────────────────

  const filteredHistory = useMemo(() => {
    return combinedHistory.filter((entry) => {
      if (filters.userId && entry.userId !== filters.userId) return false;
      if (filters.types.length > 0 && !filters.types.includes(entry.type)) return false;
      if (filters.searchQuery) {
        const q = filters.searchQuery.toLowerCase();
        if (!entry.description.toLowerCase().includes(q) && !entry.userName.toLowerCase().includes(q)) {
          return false;
        }
      }
      return true;
    });
  }, [combinedHistory, filters]);

  // ── Derived: groupedHistory + dateKeys ────────────────────────────────────

  const groupedHistory = useMemo(() => groupByDate(filteredHistory, 'timestamp'), [filteredHistory]);
  const dateKeys = useMemo(
    () => Array.from(groupedHistory.keys()).sort().reverse(),
    [groupedHistory],
  );

  // Auto-expand first (most recent) date group
  useEffect(() => {
    const firstDateKey = dateKeys[0];
    if (firstDateKey && expandedDates.size === 0) {
      setExpandedDates(new Set([firstDateKey]));
    }
  }, [dateKeys, expandedDates.size]);

  // ── toggleDateExpanded ────────────────────────────────────────────────────

  const toggleDateExpanded = useCallback((dateKey: string) => {
    setExpandedDates((prev) => {
      const next = new Set(prev);
      if (next.has(dateKey)) {
        next.delete(dateKey);
      } else {
        next.add(dateKey);
      }
      return next;
    });
  }, []);

  // ── Derived: uniqueUsers ──────────────────────────────────────────────────

  const uniqueUsers = useMemo(
    () =>
      Array.from(
        new Map(combinedHistory.map((e) => [e.userId, { id: e.userId, name: e.userName }])).values()
      ),
    [combinedHistory],
  );

  // ── Derived: flatItems for VirtualList ───────────────────────────────────

  const flatItems = useMemo<FlatItem[]>(() => {
    const items: FlatItem[] = [];
    for (const dateKey of dateKeys) {
      const entries = groupedHistory.get(dateKey) ?? [];
      items.push({ kind: 'header', dateKey, count: entries.length });
      if (expandedDates.has(dateKey)) {
        for (const entry of entries) {
          items.push({ kind: 'entry', entry });
        }
      }
    }
    return items;
  }, [dateKeys, groupedHistory, expandedDates]);

  // ── Handlers ─────────────────────────────────────────────────────────────

  const handleRestore = useCallback(
    async (version: number) => {
      setIsRestoring(true);
      try {
        await restoreToVersion(canvasId, version);
        onClose();
      } catch (error) {
        logger.error('Failed to restore:', error);
      } finally {
        setIsRestoring(false);
      }
    },
    [canvasId, restoreToVersion, onClose],
  );

  const handlePreview = useCallback((version: number) => {
    setPreviewVersion(version);
  }, []);

  const handleRefresh = useCallback(() => {
    fetchHistory(canvasId, 1);
  }, [canvasId, fetchHistory]);

  const handleRetryError = useCallback(() => {
    clearHistoryLoadError();
    fetchHistory(canvasId, 1);
  }, [canvasId, clearHistoryLoadError, fetchHistory]);

  const handleVirtualScroll = useCallback(
    (scrollTop: number) => {
      const totalH = flatItems.reduce(
        (sum, item) => sum + (item.kind === 'header' ? HEADER_HEIGHT : ENTRY_HEIGHT),
        0,
      );
      if (totalH - scrollTop - listHeight < 100 && hasMore && !isLoading) {
        fetchMoreHistory(canvasId);
      }
    },
    [flatItems, listHeight, hasMore, isLoading, fetchMoreHistory, canvasId],
  );

  const handleNativeScroll = useCallback(
    (scrollTop: number, scrollHeight: number, clientHeight: number) => {
      if (isLoading || !hasMore) return;
      if (scrollHeight - scrollTop - clientHeight < 100) {
        fetchMoreHistory(canvasId);
      }
    },
    [canvasId, fetchMoreHistory, isLoading, hasMore],
  );

  // ── Stable item helpers ───────────────────────────────────────────────────

  const getItemHeight = useCallback(
    (item: FlatItem) => (item.kind === 'header' ? HEADER_HEIGHT : ENTRY_HEIGHT),
    [],
  );

  const getItemKey = useCallback(
    (item: FlatItem) => (item.kind === 'header' ? `h-${item.dateKey}` : `e-${item.entry.id}`),
    [],
  );

  return {
    combinedHistory,
    isLoading,
    hasMore,
    historyLoadError,
    currentVersion,
    filters,
    setSearchQuery,
    setUserId,
    toggleTypeFilter,
    clearFilters,
    hasActiveFilters,
    showFilters,
    setShowFilters,
    expandedDates,
    toggleDateExpanded,
    previewVersion,
    setPreviewVersion,
    isRestoring,
    filteredHistory,
    uniqueUsers,
    flatItems,
    listHeight,
    setListHeight,
    handleRestore,
    handlePreview,
    handleRefresh,
    handleRetryError,
    handleVirtualScroll,
    handleNativeScroll,
    getItemHeight,
    getItemKey,
  };
}
