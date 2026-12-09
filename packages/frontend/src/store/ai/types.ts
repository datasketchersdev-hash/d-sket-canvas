/**
 * AI Store — shared types for all slices
 */

import type {
  Template,
  GenerationHistoryItem,
  GenerateOptions,
  SSEEventData,
  CreditBalance,
} from '@/types/ai';
import type { CanvasNode, CanvasEdge } from '@/types/canvas';

// ─── Generation slice ────────────────────────────────────────────────────────

export interface AIGenerationState {
  isGenerating: boolean;
  currentTaskId: string | null;
  progress: number;
  currentStep: string;
  generatedNodes: CanvasNode[];
  generatedEdges: CanvasEdge[];
  error: string | null;
  /** FE-AI-403-UX-001: 403 응답 또는 Free 플랜 제한 시 true */
  isUpgradeRequired: boolean;
  /** #78: Detected diagram type from AI generation */
  diagramType: string | null;
  /** SSE reconnection state */
  sseReconnectAttempts: number;
  // eventSource and sseReconnectTimeoutId moved to module scope in generationSlice (#1069)
  /** #950: Last received SSE event sequence number */
  lastSeq: number;
  /** Placement offset for avoiding overlap with existing nodes */
  placementOffset: { x: number; y: number };
}

export interface AIGenerationActions {
  startGeneration: (prompt: string, options: GenerateOptions) => Promise<void>;
  cancelGeneration: () => Promise<void>;
  clearGeneration: () => void;
  setProgress: (progress: number, step?: string) => void;
  addGeneratedNode: (node: CanvasNode) => void;
  addGeneratedEdge: (edge: CanvasEdge) => void;
  setError: (error: string | null) => void;
  handleSSEMessage: (data: SSEEventData) => void;
}

// ─── Review slice ────────────────────────────────────────────────────────────

export interface AIReviewState {
  /** #947: Review mode — user picks which generated nodes to accept */
  isReviewMode: boolean;
  acceptedNodeIds: Set<string>;
}

export interface AIReviewActions {
  enterReviewMode: () => void;
  toggleNodeAcceptance: (nodeId: string) => void;
  acceptAllNodes: () => void;
  rejectAllNodes: () => void;
  confirmAccepted: () => void;
}

// ─── Credit slice ────────────────────────────────────────────────────────────

export interface AICreditState {
  creditBalance: CreditBalance | null;
  isLoadingBalance: boolean;
  estimatedCredits: number;
}

export interface AICreditActions {
  fetchBalance: () => Promise<void>;
  setEstimatedCredits: (credits: number) => void;
}

// ─── Template slice ──────────────────────────────────────────────────────────

export interface AITemplateState {
  templates: Template[];
  isLoadingTemplates: boolean;
}

export interface AITemplateActions {
  fetchTemplates: () => Promise<void>;
}

// ─── History slice ───────────────────────────────────────────────────────────

export interface AIHistoryState {
  history: GenerationHistoryItem[];
  isLoadingHistory: boolean;
}

export interface AIHistoryActions {
  fetchHistory: () => Promise<void>;
  clearHistory: () => void;
}

// ─── BYOK Config slice ──────────────────────────────────────────────────────

export interface AIConfigState {
  defaultByokProvider: string | null;
  defaultByokModel: string | null;
}

export interface AIConfigActions {
  setDefaultByok: (provider: string | null, model: string | null) => void;
}

// ─── Combined store type ─────────────────────────────────────────────────────

export type AIState =
  AIGenerationState &
  AIReviewState &
  AICreditState &
  AITemplateState &
  AIHistoryState &
  AIConfigState;

export type AIActions =
  AIGenerationActions &
  AIReviewActions &
  AICreditActions &
  AITemplateActions &
  AIHistoryActions &
  AIConfigActions & {
    reset: () => void;
  };

export type AIStore = AIState & AIActions;
