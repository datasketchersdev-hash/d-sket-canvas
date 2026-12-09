/**
 * History Store
 * Dedicated store for undo/redo history management
 */

import { create } from 'zustand';
import { devtools, subscribeWithSelector } from 'zustand/middleware';

import type {
  HistoryEntry,
  HistoryEntryInput,
  HistoryOperationType,
} from '@/types/history';
import { generateId } from '@/lib/utils';
import { historyApi } from '@/lib/api/history';
import { loggers } from '@/lib/logger';
// EPIC #1315 C: preview slice 물리 분리
import { useHistoryPreviewStore } from '@/store/historyPreviewStore';
// EPIC #1312 C-2: pure filter helpers
import {
  filterHistoryByUser,
  filterHistoryByType,
  filterHistoryByDateRange,
  combineHistoryTimeline,
} from '@/lib/history/history-filters';

/**
 * Debounce delay for pushHistory — consecutive changes within this window
 * are merged into a single history entry (last-write-wins on description/data).
 */
const PUSH_HISTORY_DEBOUNCE_MS = 500;

const log = loggers.store;

/**
 * History store state
 */
interface HistoryState {
  // Local undo/redo stacks
  undoStack: HistoryEntry[];
  redoStack: HistoryEntry[];
  maxHistorySize: number;

  // Server history (for history browser)
  serverHistory: HistoryEntry[];
  isLoadingHistory: boolean;
  historyPage: number;
  hasMoreHistory: boolean;

  // Current state
  currentVersion: number;
  lastSavedVersion: number;

  // Load error (shown in HistoryBrowser when fetch fails — BE-VERSIONING-001)
  historyLoadError: string | null;

  // Preview state는 #1315 C에서 historyPreviewStore로 분리됨.
  // 본 store에는 더 이상 보관하지 않는다 — useHistoryPreviewStore.getState()로 접근.

  // Internal: pending push and its debounce timer.
  _pushDebounceTimer: ReturnType<typeof setTimeout> | null;
  _pendingHistoryEntry: HistoryEntry | null;
}

/**
 * History store actions
 */
interface HistoryActions {
  // Local undo/redo actions
  pushHistory: (entry: HistoryEntryInput, immediate?: boolean) => string;
  undo: () => HistoryEntry | null;
  redo: () => HistoryEntry | null;
  canUndo: () => boolean;
  canRedo: () => boolean;
  clearHistory: () => void;

  // Stack accessors
  getUndoDescription: () => string | null;
  getRedoDescription: () => string | null;

  // Server sync
  fetchHistory: (canvasId: string, page?: number) => Promise<void>;
  fetchMoreHistory: (canvasId: string) => Promise<void>;
  restoreToVersion: (canvasId: string, version: number) => Promise<void>;

  // Collaboration filtering
  filterByUser: (userId: string) => HistoryEntry[];
  filterByType: (type: HistoryOperationType) => HistoryEntry[];
  filterByDateRange: (startDate: Date, endDate: Date) => HistoryEntry[];

  // Preview mode — historyPreviewStore로 분리됨.
  // 기존 호출처 호환을 위해 facade actions를 유지 (인라인 delegation).
  setPreviewVersion: (version: number | null) => void;
  exitPreviewMode: () => void;

  // Version management
  setCurrentVersion: (version: number) => void;
  setLastSavedVersion: (version: number) => void;
  incrementVersion: () => number;

  // Clear load error
  clearHistoryLoadError: () => void;

  // Reset
  reset: () => void;
}

/**
 * Default maximum history size
 */
const DEFAULT_MAX_HISTORY_SIZE = 100;

/**
 * Initial state
 */
const initialState: HistoryState = {
  undoStack: [],
  redoStack: [],
  maxHistorySize: DEFAULT_MAX_HISTORY_SIZE,
  serverHistory: [],
  isLoadingHistory: false,
  historyPage: 1,
  hasMoreHistory: true,
  currentVersion: 0,
  lastSavedVersion: 0,
  historyLoadError: null,
  _pushDebounceTimer: null,
  _pendingHistoryEntry: null,
};

/**
 * History store
 */
export const useHistoryStore = create<HistoryState & HistoryActions>()(
  devtools(
    subscribeWithSelector((set, get) => ({
      ...initialState,

      /**
       * Push a new entry to the history stack.
       *
       * Consecutive calls within PUSH_HISTORY_DEBOUNCE_MS are merged into a
       * single entry (last-write-wins). This prevents rapid typing / drag
       * operations from flooding the undo stack. Discrete actions commit any
       * pending edit first so each operation can be undone independently.
       */
      pushHistory: (entry, immediate = false) => {
        const state = get();
        const newEntry: HistoryEntry = {
          ...entry,
          id: generateId(),
          timestamp: Date.now(),
        };

        if (state._pushDebounceTimer !== null) {
          clearTimeout(state._pushDebounceTimer);
        }

        const commit = (entries: HistoryEntry[]) => {
          set(
            (history) => ({
              undoStack: [...history.undoStack, ...entries].slice(-history.maxHistorySize),
              redoStack: [],
              currentVersion: newEntry.canvasVersion,
              _pushDebounceTimer: null,
              _pendingHistoryEntry: null,
            }),
            false,
            'pushHistory',
          );
        };

        if (immediate) {
          commit(state._pendingHistoryEntry ? [state._pendingHistoryEntry, newEntry] : [newEntry]);
          return newEntry.id;
        }

        const timer = setTimeout(() => {
          if (get()._pendingHistoryEntry === newEntry) commit([newEntry]);
        }, PUSH_HISTORY_DEBOUNCE_MS);

        set(
          {
            _pushDebounceTimer: timer,
            _pendingHistoryEntry: newEntry,
            currentVersion: entry.canvasVersion,
          },
          false,
          'pushHistory/debouncing',
        );
        return newEntry.id;
      },

      /**
       * Undo the last action
       * #55: 디바운스 타이머가 남아있으면 먼저 플러시하여 race condition 방지
       */
      undo: () => {
        const state = get();

        // 디바운스 중인 엔트리가 있으면 취소 (undo 시점에 미확정 엔트리가 스택에 오염되지 않도록)
        if (state._pushDebounceTimer !== null) {
          clearTimeout(state._pushDebounceTimer);
          set({ _pushDebounceTimer: null, _pendingHistoryEntry: null }, false, 'undo/flushDebounce');
        }

        if (state.undoStack.length === 0) return null;

        const entry = state.undoStack[state.undoStack.length - 1];
        if (!entry) return null;

        const newUndoStack = state.undoStack.slice(0, -1);
        const newRedoStack: HistoryEntry[] = [...state.redoStack, entry];

        // Derive version from the entry that will become the new top of the
        // undo stack, falling back to lastSavedVersion when the stack is empty.
        // Using `currentVersion - 1` was incorrect when versions are non-sequential.
        const prevEntry = newUndoStack[newUndoStack.length - 1];
        const prevVersion = prevEntry?.canvasVersion ?? state.lastSavedVersion;

        set(
          {
            undoStack: newUndoStack,
            redoStack: newRedoStack,
            currentVersion: prevVersion,
          },
          false,
          'undo'
        );

        return entry;
      },

      /**
       * Redo the last undone action
       * #55: 디바운스 타이머가 남아있으면 먼저 플러시하여 race condition 방지
       */
      redo: () => {
        const state = get();

        // 디바운스 중인 엔트리가 있으면 취소
        if (state._pushDebounceTimer !== null) {
          clearTimeout(state._pushDebounceTimer);
          set({ _pushDebounceTimer: null, _pendingHistoryEntry: null }, false, 'redo/flushDebounce');
        }

        if (state.redoStack.length === 0) return null;

        const entry = state.redoStack[state.redoStack.length - 1];
        if (!entry) return null;

        const newRedoStack = state.redoStack.slice(0, -1);
        const newUndoStack: HistoryEntry[] = [...state.undoStack, entry];

        set(
          {
            undoStack: newUndoStack,
            redoStack: newRedoStack,
            currentVersion: entry.canvasVersion,
          },
          false,
          'redo'
        );

        return entry;
      },

      /**
       * Check if undo is possible
       */
      canUndo: () => {
        return get().undoStack.length > 0;
      },

      /**
       * Check if redo is possible
       */
      canRedo: () => {
        return get().redoStack.length > 0;
      },

      /**
       * Get description of the next undo action
       */
      getUndoDescription: () => {
        const state = get();
        if (state.undoStack.length === 0) return null;
        const entry = state.undoStack[state.undoStack.length - 1];
        return entry?.description ?? null;
      },

      /**
       * Get description of the next redo action
       */
      getRedoDescription: () => {
        const state = get();
        if (state.redoStack.length === 0) return null;
        const entry = state.redoStack[state.redoStack.length - 1];
        return entry?.description ?? null;
      },

      /**
       * Clear all history
       * #338: Cancel any pending debounce timer to prevent memory leak
       */
      clearHistory: () => {
        const timer = get()._pushDebounceTimer;
        if (timer !== null) {
          clearTimeout(timer);
        }
        set(
          {
            undoStack: [],
            redoStack: [],
            serverHistory: [],
            historyPage: 1,
            hasMoreHistory: true,
            _pushDebounceTimer: null,
            _pendingHistoryEntry: null,
          },
          false,
          'clearHistory'
        );
      },

      /**
       * Fetch history from server
       */
      fetchHistory: async (canvasId: string, page = 1) => {
        set({ isLoadingHistory: true }, false, 'fetchHistory/pending');

        try {
          const response = await historyApi.getHistory(canvasId, {
            page,
            limit: 20,
          });

          // Defensive: BE might return undefined entries on format change
          const entries = Array.isArray(response.entries) ? response.entries : [];

          set(
            {
              serverHistory: page === 1 ? entries : get().serverHistory,
              historyPage: page,
              hasMoreHistory: response.hasMore ?? false,
              isLoadingHistory: false,
              historyLoadError: null,
            },
            false,
            'fetchHistory/fulfilled'
          );
        } catch (error) {
          log.error('Failed to fetch history:', error);
          set(
            {
              isLoadingHistory: false,
              historyLoadError: '히스토리를 불러오지 못했습니다. 새로고침을 시도해주세요.',
            },
            false,
            'fetchHistory/rejected'
          );
        }
      },

      /**
       * Fetch more history (pagination)
       */
      fetchMoreHistory: async (canvasId: string) => {
        const state = get();
        if (!state.hasMoreHistory || state.isLoadingHistory) return;

        set({ isLoadingHistory: true }, false, 'fetchMoreHistory/pending');

        try {
          const nextPage = state.historyPage + 1;
          const response = await historyApi.getHistory(canvasId, {
            page: nextPage,
            limit: 20,
          });

          // Defensive: BE might return undefined entries on format change
          const moreEntries = Array.isArray(response.entries) ? response.entries : [];

          set(
            {
              serverHistory: [...state.serverHistory, ...moreEntries],
              historyPage: nextPage,
              hasMoreHistory: response.hasMore ?? false,
              isLoadingHistory: false,
            },
            false,
            'fetchMoreHistory/fulfilled'
          );
        } catch (error) {
          log.error('Failed to fetch more history:', error);
          set({ isLoadingHistory: false }, false, 'fetchMoreHistory/rejected');
        }
      },

      /**
       * Restore canvas to a specific version
       */
      restoreToVersion: async (canvasId: string, version: number) => {
        set({ isLoadingHistory: true }, false, 'restoreToVersion/pending');

        try {
          const result = await historyApi.restore(canvasId, version);

          if (result.success) {
            set(
              {
                currentVersion: result.version,
                isLoadingHistory: false,
              },
              false,
              'restoreToVersion/fulfilled'
            );
            // preview state는 historyPreviewStore로 분리됨 (#1315 C)
            useHistoryPreviewStore.getState().exitPreviewMode();
          }
        } catch (error) {
          log.error('Failed to restore version:', error);
          set({ isLoadingHistory: false }, false, 'restoreToVersion/rejected');
          throw error;
        }
      },

      /**
       * Filter history by user — pure helper에 위임 (C-2)
       */
      filterByUser: (userId: string) => {
        const state = get();
        return filterHistoryByUser(
          combineHistoryTimeline(state.undoStack, state.serverHistory),
          userId,
        );
      },

      /**
       * Filter history by operation type — pure helper에 위임 (C-2)
       */
      filterByType: (type: HistoryOperationType) => {
        const state = get();
        return filterHistoryByType(
          combineHistoryTimeline(state.undoStack, state.serverHistory),
          type,
        );
      },

      /**
       * Filter history by date range — pure helper에 위임 (C-2)
       */
      filterByDateRange: (startDate: Date, endDate: Date) => {
        const state = get();
        return filterHistoryByDateRange(
          combineHistoryTimeline(state.undoStack, state.serverHistory),
          startDate,
          endDate,
        );
      },

      /**
       * Set preview version — historyPreviewStore로 위임 (#1315 C, physical split)
       */
      setPreviewVersion: (version: number | null) => {
        useHistoryPreviewStore.getState().setPreviewVersion(version);
      },

      /**
       * Exit preview mode — historyPreviewStore로 위임 (#1315 C)
       */
      exitPreviewMode: () => {
        useHistoryPreviewStore.getState().exitPreviewMode();
      },

      /**
       * Set current version
       */
      setCurrentVersion: (version: number) => {
        set({ currentVersion: version }, false, 'setCurrentVersion');
      },

      /**
       * Set last saved version
       */
      setLastSavedVersion: (version: number) => {
        set({ lastSavedVersion: version }, false, 'setLastSavedVersion');
      },

      /**
       * Increment and return the new version
       */
      incrementVersion: () => {
        const newVersion = get().currentVersion + 1;
        set({ currentVersion: newVersion }, false, 'incrementVersion');
        return newVersion;
      },

      /**
       * Clear history load error
       */
      clearHistoryLoadError: () => {
        set({ historyLoadError: null }, false, 'clearHistoryLoadError');
      },

      /**
       * Reset store to initial state
       */
      reset: () => {
        // Clean up any pending debounce timer before wiping state
        const timer = get()._pushDebounceTimer;
        if (timer !== null) {
          clearTimeout(timer);
        }
        set(initialState, false, 'reset');
      },
    })),
    { name: 'history-store' }
  )
);

/**
 * Selector hooks for optimized re-renders
 */
export const useUndoStack = () => useHistoryStore((state) => state.undoStack);
export const useRedoStack = () => useHistoryStore((state) => state.redoStack);
export const useServerHistory = () => useHistoryStore((state) => state.serverHistory);
export const useIsLoadingHistory = () => useHistoryStore((state) => state.isLoadingHistory);
export const useHasMoreHistory = () => useHistoryStore((state) => state.hasMoreHistory);
export const useCurrentVersion = () => useHistoryStore((state) => state.currentVersion);
// Preview slice는 historyPreviewStore로 분리됨 (#1315 C). 기존 셀렉터는 facade로 유지.
export const useIsPreviewMode = () => useHistoryPreviewStore((state) => state.isPreviewMode);
export const usePreviewVersion = () => useHistoryPreviewStore((state) => state.previewVersion);
export const useHistoryLoadError = () => useHistoryStore((state) => state.historyLoadError);

// ============================================================================
// Domain-grouped bundle hooks (#1312 C-2 step 2)
//
// historyStore의 본격 physical split은 cross-cutting action(undo↔redo,
// restoreToVersion↔preview reset, filters across local+sync) 때문에 단일 PR
// 범위를 넘는다. 본 bundle hooks는 도메인별 consumer API를 미리 노출해 future
// store split의 디딤돌을 만든다. 기존 individual selector hooks(useUndoStack 등)는
// 그대로 작동.
//
// 사용 예:
//   const { undoStack, redoStack, undo, redo, canUndo } = useHistoryLocal();
//   const { serverHistory, isLoadingHistory, fetchHistory } = useHistorySync();
//   const { isPreviewMode, setPreviewVersion } = useHistoryPreview();
// ============================================================================

/** undo/redo 스택 + 버전 — 로컬 영구상태 슬라이스 */
export const useHistoryLocal = () => ({
  undoStack: useHistoryStore((s) => s.undoStack),
  redoStack: useHistoryStore((s) => s.redoStack),
  currentVersion: useHistoryStore((s) => s.currentVersion),
  lastSavedVersion: useHistoryStore((s) => s.lastSavedVersion),
  pushHistory: useHistoryStore((s) => s.pushHistory),
  undo: useHistoryStore((s) => s.undo),
  redo: useHistoryStore((s) => s.redo),
  canUndo: useHistoryStore((s) => s.canUndo),
  canRedo: useHistoryStore((s) => s.canRedo),
  clearHistory: useHistoryStore((s) => s.clearHistory),
  getUndoDescription: useHistoryStore((s) => s.getUndoDescription),
  getRedoDescription: useHistoryStore((s) => s.getRedoDescription),
  setCurrentVersion: useHistoryStore((s) => s.setCurrentVersion),
  setLastSavedVersion: useHistoryStore((s) => s.setLastSavedVersion),
  incrementVersion: useHistoryStore((s) => s.incrementVersion),
});

/** 서버 동기화 — 페이지네이션 + restore */
export const useHistorySync = () => ({
  serverHistory: useHistoryStore((s) => s.serverHistory),
  isLoadingHistory: useHistoryStore((s) => s.isLoadingHistory),
  hasMoreHistory: useHistoryStore((s) => s.hasMoreHistory),
  historyPage: useHistoryStore((s) => s.historyPage),
  historyLoadError: useHistoryStore((s) => s.historyLoadError),
  fetchHistory: useHistoryStore((s) => s.fetchHistory),
  fetchMoreHistory: useHistoryStore((s) => s.fetchMoreHistory),
  restoreToVersion: useHistoryStore((s) => s.restoreToVersion),
  clearHistoryLoadError: useHistoryStore((s) => s.clearHistoryLoadError),
});

/** 버전 미리보기 — preview mode 진입/종료 */
export const useHistoryPreview = () => ({
  // #1315 C: preview slice는 historyPreviewStore에서 직접 가져옴
  previewVersion: useHistoryPreviewStore((s) => s.previewVersion),
  isPreviewMode: useHistoryPreviewStore((s) => s.isPreviewMode),
  setPreviewVersion: useHistoryPreviewStore((s) => s.setPreviewVersion),
  exitPreviewMode: useHistoryPreviewStore((s) => s.exitPreviewMode),
});

/**
 * Combined history (local + server)
 */
export const useCombinedHistory = () => {
  const undoStack = useUndoStack();
  const serverHistory = useServerHistory();

  // Defensive guard: ensure arrays even if store was set to undefined by a race
  const safeUndoStack = Array.isArray(undoStack) ? undoStack : [];
  const safeServerHistory = Array.isArray(serverHistory) ? serverHistory : [];

  // Combine and deduplicate by ID, preferring local entries
  const combined = [...safeUndoStack];
  const localIds = new Set(safeUndoStack.map((e) => e.id));

  for (const entry of safeServerHistory) {
    if (!localIds.has(entry.id)) {
      combined.push(entry);
    }
  }

  // Sort by timestamp descending (most recent first)
  return combined.sort((a, b) => b.timestamp - a.timestamp);
};
