/**
 * AI Template Slice
 * Template fetching and management
 */

import type { StateCreator } from 'zustand';
import { aiApi, defaultTemplates } from '@/lib/api/ai';
import { loggers } from '@/lib/logger';
import type { AIStore, AITemplateState, AITemplateActions } from './types';

export const templateInitialState: AITemplateState = {
  templates: defaultTemplates,
  isLoadingTemplates: false,
};

export const createTemplateSlice: StateCreator<
  AIStore,
  [['zustand/devtools', never]],
  [],
  AITemplateState & AITemplateActions
> = (set) => ({
  ...templateInitialState,

  fetchTemplates: async () => {
    set({ isLoadingTemplates: true });
    try {
      const templates = await aiApi.getTemplates();
      set({
        templates: templates.length > 0 ? templates : defaultTemplates,
        isLoadingTemplates: false,
      });
    } catch (error) {
      loggers.ai.error('Failed to fetch templates:', error);
      set({ templates: defaultTemplates, isLoadingTemplates: false });
    }
  },
});
