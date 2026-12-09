/**
 * @module types/ai
 * @description AI type definitions barrel export.
 *
 * Organized by concern for SDK extraction readiness (OSS-003):
 *
 * ## SDK-bound types (generic, reusable)
 * - `generation.ts` — DiagramType, LayoutResult, GenerateRequest/Response
 * - `sse.ts` — SSE streaming event types
 *
 * ## Application-specific types
 * - `credits.ts` — Credit balance, transactions, billing
 * - `usage.ts` — Usage stats, history, templates, UI metadata
 *
 * @see https://git.data-sketchers.dev/d-sket/core/d-sket-canvas/-/issues/918
 */

// ─── SDK-bound types ────────────────────────────────────────────────────────

export type {
  DiagramType,
  RecommendConfidenceLabel,
  RecommendTypeResponse,
  DiagramStyle,
  Language,
  DetailLevel,
  GenerateRequest,
  GenerateResponse,
  GenerationStatusType,
  GenerationRequestSummary,
  GenerationProgress,
  GenerationResultPreview,
  GenerationError,
  GenerationStatus,
  GeneratedCanvas,
  GenerateOptions,
} from './generation';

export type {
  SSEEventType,
  SSEProgressData,
  SSENodeData,
  SSEEdgeData,
  SSEThinkingData,
  SSECompleteData,
  SSEErrorData,
  SSECatchupData,
  SSEEventData,
  SSEEvent,
  SSEEdgePatch,
} from './sse';

// ─── Application-specific types ─────────────────────────────────────────────

export type {
  CreditTier,
  CreditBalanceSummary,
  CreditBalance,
  EstimateRequest,
  CreditBreakdown,
  CreditEstimate,
  TransactionType,
  CreditTransaction,
  TransactionParams,
  TransactionPagination,
  TransactionSummary,
  TransactionList,
  CreditPurchasePayload,
} from './credits';

export type {
  GenerationHistoryItem,
  HistoryParams,
  HistoryPagination,
  HistoryResponse,
  GenerationHistory,
  UsagePeriod,
  UsageByDiagramType,
  DailyUsage,
  UsageOverview,
  UsageTrend,
  MostUsedTemplate,
  UsageStats,
  Template,
  DiagramTypeInfo,
  LanguageInfo,
  StyleInfo,
} from './usage';
