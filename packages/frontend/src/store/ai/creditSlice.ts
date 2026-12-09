/**
 * AI Credit Slice
 * Credit balance fetching and estimation
 */

import type { StateCreator } from 'zustand';
import { creditApi } from '@/lib/api/ai';
import { loggers } from '@/lib/logger';
import type { AIStore, AICreditState, AICreditActions } from './types';

export const creditInitialState: AICreditState = {
  creditBalance: null,
  isLoadingBalance: false,
  estimatedCredits: 0,
};

export const createCreditSlice: StateCreator<
  AIStore,
  [['zustand/devtools', never]],
  [],
  AICreditState & AICreditActions
> = (set) => ({
  ...creditInitialState,

  fetchBalance: async () => {
    set({ isLoadingBalance: true });
    try {
      const creditBalance = await creditApi.getBalance();
      set({ creditBalance, isLoadingBalance: false });
    } catch (error) {
      loggers.ai.error('Failed to fetch balance:', error);
      set({ isLoadingBalance: false });
    }
  },

  setEstimatedCredits: (credits) => {
    set({ estimatedCredits: credits });
  },
});
