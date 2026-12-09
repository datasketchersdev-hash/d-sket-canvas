/**
 * AI History Slice
 * Generation history fetching
 */

import type { StateCreator } from 'zustand';
import { aiApi } from '@/lib/api/ai';
import { loggers } from '@/lib/logger';
import type { AIStore, AIHistoryState, AIHistoryActions } from './types';

export const historyInitialState: AIHistoryState = {
  history: [],
  isLoadingHistory: false,
};

export const createHistorySlice: StateCreator<
  AIStore,
  [['zustand/devtools', never]],
  [],
  AIHistoryState & AIHistoryActions
> = (set) => ({
  ...historyInitialState,

  fetchHistory: async () => {
    set({ isLoadingHistory: true });
    try {
      const response = await aiApi.getHistory({ limit: 20 });
      set({ history: response.items, isLoadingHistory: false });
    } catch (error) {
      loggers.ai.error('Failed to fetch history:', error);
      set({ isLoadingHistory: false });
    }
  },

  clearHistory: () => {
    set({ history: [] });
  },
});
