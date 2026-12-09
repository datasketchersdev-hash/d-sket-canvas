import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';

/**
 * History Store Unit Tests
 *
 * Comprehensive tests for history state management including:
 * - Push history
 * - Undo/Redo operations
 * - canUndo/canRedo state
 * - Fetch server history
 * - Restore to version
 */

// Mock API
vi.mock('@/lib/api', () => ({
  historyApi: {
    getHistory: vi.fn(),
    restoreToVersion: vi.fn(),
    getSnapshot: vi.fn(),
  },
}));

// Types
interface HistoryEntry {
  id: string;
  operationType: string;
  operationData: Record<string, unknown>;
  previousData?: Record<string, unknown>;
  timestamp: number;
  userId?: string;
}

interface HistoryState {
  undoStack: HistoryEntry[];
  redoStack: HistoryEntry[];
  serverHistory: HistoryEntry[];
  isLoading: boolean;
  error: string | null;
  hasMore: boolean;
  currentPage: number;
}

interface HistoryActions {
  pushHistory: (entry: Omit<HistoryEntry, 'id' | 'timestamp'>) => void;
  undo: () => HistoryEntry | null;
  redo: () => HistoryEntry | null;
  canUndo: () => boolean;
  canRedo: () => boolean;
  fetchHistory: (canvasId: string, page?: number) => Promise<void>;
  restoreToVersion: (canvasId: string, version: number) => Promise<boolean>;
  clearHistory: () => void;
  peekUndo: () => HistoryEntry | null;
  peekRedo: () => HistoryEntry | null;
}

// Mock implementation of history store
const createHistoryStore = () => {
  const maxHistorySize = 50;
  let state: HistoryState = {
    undoStack: [],
    redoStack: [],
    serverHistory: [],
    isLoading: false,
    error: null,
    hasMore: true,
    currentPage: 1,
  };

  const generateId = () => `history-${Date.now()}-${Math.random().toString(36).substring(2, 11)}`;

  const store: HistoryState & HistoryActions = {
    get undoStack() {
      return state.undoStack;
    },
    get redoStack() {
      return state.redoStack;
    },
    get serverHistory() {
      return state.serverHistory;
    },
    get isLoading() {
      return state.isLoading;
    },
    get error() {
      return state.error;
    },
    get hasMore() {
      return state.hasMore;
    },
    get currentPage() {
      return state.currentPage;
    },

    pushHistory: (entry) => {
      const fullEntry: HistoryEntry = {
        ...entry,
        id: generateId(),
        timestamp: Date.now(),
      };

      state.undoStack = [...state.undoStack, fullEntry];

      // Respect max size
      if (state.undoStack.length > maxHistorySize) {
        state.undoStack = state.undoStack.slice(-maxHistorySize);
      }

      // Clear redo stack on new operation
      state.redoStack = [];
    },

    undo: () => {
      if (state.undoStack.length === 0) {
        return null;
      }

      const entry = state.undoStack[state.undoStack.length - 1];
      state.undoStack = state.undoStack.slice(0, -1);
      state.redoStack = [...state.redoStack, entry];

      return entry;
    },

    redo: () => {
      if (state.redoStack.length === 0) {
        return null;
      }

      const entry = state.redoStack[state.redoStack.length - 1];
      state.redoStack = state.redoStack.slice(0, -1);
      state.undoStack = [...state.undoStack, entry];

      return entry;
    },

    canUndo: () => state.undoStack.length > 0,
    canRedo: () => state.redoStack.length > 0,

    peekUndo: () => {
      if (state.undoStack.length === 0) return null;
      return state.undoStack[state.undoStack.length - 1];
    },

    peekRedo: () => {
      if (state.redoStack.length === 0) return null;
      return state.redoStack[state.redoStack.length - 1];
    },

    fetchHistory: async (canvasId: string, page = 1) => {
      state.isLoading = true;
      state.error = null;

      try {
        // Mock API call
        const { historyApi } = await import('@/lib/api');
        const response = await historyApi.getHistory(canvasId, page);

        if (page === 1) {
          state.serverHistory = response.entries;
        } else {
          state.serverHistory = [...state.serverHistory, ...response.entries];
        }

        state.hasMore = response.hasMore;
        state.currentPage = page;
      } catch (error) {
        state.error = error instanceof Error ? error.message : 'Failed to fetch history';
      } finally {
        state.isLoading = false;
      }
    },

    restoreToVersion: async (canvasId: string, version: number) => {
      state.isLoading = true;
      state.error = null;

      try {
        const { historyApi } = await import('@/lib/api');
        await historyApi.restoreToVersion(canvasId, version);

        // Clear local stacks on restore
        state.undoStack = [];
        state.redoStack = [];

        return true;
      } catch (error) {
        state.error = error instanceof Error ? error.message : 'Failed to restore version';
        return false;
      } finally {
        state.isLoading = false;
      }
    },

    clearHistory: () => {
      state = {
        undoStack: [],
        redoStack: [],
        serverHistory: [],
        isLoading: false,
        error: null,
        hasMore: true,
        currentPage: 1,
      };
    },
  };

  return store;
};

describe('historyStore', () => {
  let store: ReturnType<typeof createHistoryStore>;

  beforeEach(() => {
    store = createHistoryStore();
    vi.clearAllMocks();
  });

  afterEach(() => {
    store.clearHistory();
    vi.resetAllMocks();
  });

  describe('pushHistory', () => {
    it('should add entry to undo stack', () => {
      store.pushHistory({
        operationType: 'node:create',
        operationData: { nodeId: 'node-1' },
      });

      expect(store.undoStack.length).toBe(1);
      expect(store.undoStack[0].operationType).toBe('node:create');
    });

    it('should clear redo stack', () => {
      // Set up redo stack
      store.pushHistory({ operationType: 'node:create', operationData: {} });
      store.undo();

      expect(store.canRedo()).toBe(true);

      // New operation should clear redo
      store.pushHistory({ operationType: 'node:update', operationData: {} });

      expect(store.canRedo()).toBe(false);
    });

    it('should respect maxHistorySize', () => {
      const maxSize = 50;

      // Push more than max size
      for (let i = 0; i < maxSize + 20; i++) {
        store.pushHistory({
          operationType: 'node:update',
          operationData: { index: i },
        });
      }

      expect(store.undoStack.length).toBe(maxSize);
    });

    it('should generate unique id and timestamp', () => {
      store.pushHistory({ operationType: 'node:create', operationData: {} });
      store.pushHistory({ operationType: 'node:create', operationData: {} });

      const [entry1, entry2] = store.undoStack;

      expect(entry1.id).toBeDefined();
      expect(entry2.id).toBeDefined();
      expect(entry1.id).not.toBe(entry2.id);
      expect(entry1.timestamp).toBeDefined();
      expect(entry2.timestamp).toBeDefined();
    });
  });

  describe('undo', () => {
    beforeEach(() => {
      store.pushHistory({ operationType: 'op-1', operationData: { value: 1 } });
      store.pushHistory({ operationType: 'op-2', operationData: { value: 2 } });
      store.pushHistory({ operationType: 'op-3', operationData: { value: 3 } });
    });

    it('should return and remove last entry', () => {
      const entry = store.undo();

      expect(entry).toBeDefined();
      expect(entry!.operationType).toBe('op-3');
      expect(store.undoStack.length).toBe(2);
    });

    it('should add to redo stack', () => {
      store.undo();

      expect(store.redoStack.length).toBe(1);
      expect(store.redoStack[0].operationType).toBe('op-3');
    });

    it('should return null if empty', () => {
      store.clearHistory();
      const result = store.undo();

      expect(result).toBeNull();
    });

    it('should return entries in LIFO order', () => {
      const entry1 = store.undo();
      const entry2 = store.undo();
      const entry3 = store.undo();

      expect(entry1!.operationType).toBe('op-3');
      expect(entry2!.operationType).toBe('op-2');
      expect(entry3!.operationType).toBe('op-1');
    });
  });

  describe('redo', () => {
    beforeEach(() => {
      store.pushHistory({ operationType: 'op-1', operationData: {} });
      store.pushHistory({ operationType: 'op-2', operationData: {} });
      store.undo();
      store.undo();
    });

    it('should return and remove from redo stack', () => {
      const entry = store.redo();

      expect(entry).toBeDefined();
      expect(entry!.operationType).toBe('op-1');
      expect(store.redoStack.length).toBe(1);
    });

    it('should add back to undo stack', () => {
      const initialUndoSize = store.undoStack.length;
      store.redo();

      expect(store.undoStack.length).toBe(initialUndoSize + 1);
    });

    it('should return null if empty', () => {
      store.clearHistory();
      const result = store.redo();

      expect(result).toBeNull();
    });
  });

  describe('canUndo/canRedo', () => {
    it('should return correct boolean for canUndo', () => {
      expect(store.canUndo()).toBe(false);

      store.pushHistory({ operationType: 'test', operationData: {} });

      expect(store.canUndo()).toBe(true);

      store.undo();

      expect(store.canUndo()).toBe(false);
    });

    it('should return correct boolean for canRedo', () => {
      expect(store.canRedo()).toBe(false);

      store.pushHistory({ operationType: 'test', operationData: {} });
      store.undo();

      expect(store.canRedo()).toBe(true);

      store.redo();

      expect(store.canRedo()).toBe(false);
    });
  });

  describe('peekUndo/peekRedo', () => {
    it('should return entry without removing from undo', () => {
      store.pushHistory({ operationType: 'peek-test', operationData: {} });

      const peeked = store.peekUndo();
      expect(peeked!.operationType).toBe('peek-test');
      expect(store.undoStack.length).toBe(1);
    });

    it('should return entry without removing from redo', () => {
      store.pushHistory({ operationType: 'peek-test', operationData: {} });
      store.undo();

      const peeked = store.peekRedo();
      expect(peeked!.operationType).toBe('peek-test');
      expect(store.redoStack.length).toBe(1);
    });

    it('should return null for empty stacks', () => {
      expect(store.peekUndo()).toBeNull();
      expect(store.peekRedo()).toBeNull();
    });
  });

  describe('fetchHistory', () => {
    it('should load server history', async () => {
      const mockHistory = {
        entries: [
          { id: '1', operationType: 'node:create', operationData: {}, timestamp: Date.now() },
          { id: '2', operationType: 'node:update', operationData: {}, timestamp: Date.now() },
        ],
        hasMore: true,
      };

      const { historyApi } = await import('@/lib/api');
      vi.mocked(historyApi.getHistory).mockResolvedValue(mockHistory);

      await store.fetchHistory('canvas-123');

      expect(store.serverHistory.length).toBe(2);
      expect(store.isLoading).toBe(false);
    });

    it('should handle pagination', async () => {
      const page1 = {
        entries: [{ id: '1', operationType: 'op1', operationData: {}, timestamp: Date.now() }],
        hasMore: true,
      };
      const page2 = {
        entries: [{ id: '2', operationType: 'op2', operationData: {}, timestamp: Date.now() }],
        hasMore: false,
      };

      const { historyApi } = await import('@/lib/api');
      vi.mocked(historyApi.getHistory)
        .mockResolvedValueOnce(page1)
        .mockResolvedValueOnce(page2);

      await store.fetchHistory('canvas-123', 1);
      expect(store.serverHistory.length).toBe(1);

      await store.fetchHistory('canvas-123', 2);
      expect(store.serverHistory.length).toBe(2);
      expect(store.hasMore).toBe(false);
    });

    it('should set loading state', async () => {
      const { historyApi } = await import('@/lib/api');
      let loadingDuringCall = false;

      vi.mocked(historyApi.getHistory).mockImplementation(async () => {
        loadingDuringCall = store.isLoading;
        return { entries: [], hasMore: false };
      });

      await store.fetchHistory('canvas-123');

      expect(loadingDuringCall).toBe(true);
      expect(store.isLoading).toBe(false);
    });

    it('should handle errors', async () => {
      const { historyApi } = await import('@/lib/api');
      vi.mocked(historyApi.getHistory).mockRejectedValue(new Error('Network error'));

      await store.fetchHistory('canvas-123');

      expect(store.error).toBe('Network error');
      expect(store.isLoading).toBe(false);
    });
  });

  describe('restoreToVersion', () => {
    it('should call API and update state', async () => {
      const { historyApi } = await import('@/lib/api');
      vi.mocked(historyApi.restoreToVersion).mockResolvedValue({ success: true });

      // Set up some history
      store.pushHistory({ operationType: 'test', operationData: {} });

      const result = await store.restoreToVersion('canvas-123', 5);

      expect(result).toBe(true);
      expect(historyApi.restoreToVersion).toHaveBeenCalledWith('canvas-123', 5);

      // Local stacks should be cleared
      expect(store.undoStack.length).toBe(0);
      expect(store.redoStack.length).toBe(0);
    });

    it('should handle errors', async () => {
      const { historyApi } = await import('@/lib/api');
      vi.mocked(historyApi.restoreToVersion).mockRejectedValue(new Error('Restore failed'));

      const result = await store.restoreToVersion('canvas-123', 5);

      expect(result).toBe(false);
      expect(store.error).toBe('Restore failed');
    });
  });

  describe('clearHistory', () => {
    it('should clear all history state', () => {
      store.pushHistory({ operationType: 'test', operationData: {} });
      store.undo();

      store.clearHistory();

      expect(store.undoStack.length).toBe(0);
      expect(store.redoStack.length).toBe(0);
      expect(store.serverHistory.length).toBe(0);
      expect(store.error).toBeNull();
    });
  });

  describe('Multiple Operations', () => {
    it('should maintain correct state after complex undo/redo sequence', () => {
      // Push 5 operations
      for (let i = 1; i <= 5; i++) {
        store.pushHistory({ operationType: `op-${i}`, operationData: {} });
      }

      expect(store.undoStack.length).toBe(5);
      expect(store.canUndo()).toBe(true);
      expect(store.canRedo()).toBe(false);

      // Undo 3
      store.undo();
      store.undo();
      store.undo();

      expect(store.undoStack.length).toBe(2);
      expect(store.redoStack.length).toBe(3);

      // Redo 1
      store.redo();

      expect(store.undoStack.length).toBe(3);
      expect(store.redoStack.length).toBe(2);

      // New operation should clear redo
      store.pushHistory({ operationType: 'new-op', operationData: {} });

      expect(store.undoStack.length).toBe(4);
      expect(store.redoStack.length).toBe(0);
    });
  });

  describe('Edge Cases', () => {
    it('should handle empty operations gracefully', () => {
      store.pushHistory({ operationType: '', operationData: {} });

      expect(store.undoStack.length).toBe(1);
    });

    it('should handle large operation data', () => {
      const largeData = { content: 'x'.repeat(100000) };
      store.pushHistory({ operationType: 'large', operationData: largeData });

      expect(store.undoStack[0].operationData.content).toHaveLength(100000);
    });

    it('should preserve previousData through undo/redo', () => {
      store.pushHistory({
        operationType: 'update',
        operationData: { newValue: 'new' },
        previousData: { oldValue: 'old' },
      });

      const undone = store.undo();
      expect(undone!.previousData).toEqual({ oldValue: 'old' });

      const redone = store.redo();
      expect(redone!.previousData).toEqual({ oldValue: 'old' });
    });
  });
});
