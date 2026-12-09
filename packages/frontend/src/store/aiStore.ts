/**
 * AI Store — backward-compatible re-export
 *
 * The store implementation has been split into domain slices under ./ai/.
 * This file re-exports everything for existing import paths.
 *
 * @see ./ai/index.ts for the store composition
 * @see ./ai/types.ts for type definitions
 */

export {
  useAIStore,
  // Generation
  useIsGenerating,
  useGenerationProgress,
  useGenerationStep,
  useGeneratedNodes,
  useGeneratedEdges,
  useGenerationError,
  useIsUpgradeRequired,
  usePlacementOffset,
  // Review
  useIsReviewMode,
  useAcceptedNodeIds,
  // Credit
  useCreditBalanceData,
  useCreditBalance,
  useCreditTier,
  useCreditSummary,
  useIsLowBalance,
  // Template
  useTemplates,
  // History
  useGenerationHistory,
  // Config
  useDefaultByokProvider,
  useDefaultByokModel,
} from './ai';

export type { AIStore, AIState, AIActions } from './ai';
