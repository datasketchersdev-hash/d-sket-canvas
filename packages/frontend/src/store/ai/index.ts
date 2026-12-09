/**
 * AI Store — Zustand store composed from domain slices
 *
 * Slices:
 * - generation: SSE streaming, generation lifecycle, placement
 * - review: #947 partial accept/reject
 * - credit: balance fetching, estimation
 * - template: template gallery
 * - history: generation history
 * - config: BYOK provider/model defaults
 *
 * All public selector hooks are re-exported for backward compatibility.
 */

import { create } from 'zustand';
import { devtools } from 'zustand/middleware';

import type { AIStore } from './types';
import { createGenerationSlice, generationInitialState, closeEventSource, clearReconnectTimeout } from './generationSlice';
import { createReviewSlice, reviewInitialState } from './reviewSlice';
import { createCreditSlice, creditInitialState } from './creditSlice';
import { createTemplateSlice, templateInitialState } from './templateSlice';
import { createHistorySlice, historyInitialState } from './historySlice';
import { createConfigSlice, configInitialState } from './configSlice';

// ─── Combined initial state (for reset) ──────────────────────────────────────

const initialState = {
  ...generationInitialState,
  ...reviewInitialState,
  ...creditInitialState,
  ...templateInitialState,
  ...historyInitialState,
  ...configInitialState,
};

// ─── Store ───────────────────────────────────────────────────────────────────

export const useAIStore = create<AIStore>()(
  devtools(
    (...args) => ({
      ...createGenerationSlice(...args),
      ...createReviewSlice(...args),
      ...createCreditSlice(...args),
      ...createTemplateSlice(...args),
      ...createHistorySlice(...args),
      ...createConfigSlice(...args),

      reset: () => {
        const [set] = args;
        closeEventSource();
        clearReconnectTimeout();
        set(initialState);
      },
    }),
    { name: 'ai-store' }
  )
);

// ─── Selector hooks (backward-compatible public API) ─────────────────────────

// Generation
export const useIsGenerating = () => useAIStore((s) => s.isGenerating);
export const useGenerationProgress = () => useAIStore((s) => s.progress);
export const useGenerationStep = () => useAIStore((s) => s.currentStep);
export const useGeneratedNodes = () => useAIStore((s) => s.generatedNodes);
export const useGeneratedEdges = () => useAIStore((s) => s.generatedEdges);
export const useGenerationError = () => useAIStore((s) => s.error);
export const useIsUpgradeRequired = () => useAIStore((s) => s.isUpgradeRequired);
export const usePlacementOffset = () => useAIStore((s) => s.placementOffset);

// Review
export const useIsReviewMode = () => useAIStore((s) => s.isReviewMode);
export const useAcceptedNodeIds = () => useAIStore((s) => s.acceptedNodeIds);

// Credit
export const useCreditBalanceData = () => useAIStore((s) => s.creditBalance);
export const useCreditBalance = () => useAIStore((s) => s.creditBalance?.balance ?? 0);
export const useCreditTier = () => useAIStore((s) => s.creditBalance?.tier);
export const useCreditSummary = () => useAIStore((s) => s.creditBalance?.summary);
export const useIsLowBalance = () => useAIStore((s) => s.creditBalance?.isLowBalance ?? false);

// Template
export const useTemplates = () => useAIStore((s) => s.templates);

// History
export const useGenerationHistory = () => useAIStore((s) => s.history);

// Config
export const useDefaultByokProvider = () => useAIStore((s) => s.defaultByokProvider);
export const useDefaultByokModel = () => useAIStore((s) => s.defaultByokModel);

// Re-export types for consumers
export type { AIStore, AIState, AIActions } from './types';
