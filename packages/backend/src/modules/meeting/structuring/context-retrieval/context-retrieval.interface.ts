/**
 * Context Retrieval Interface (#1104)
 *
 * Defines the Pipeline pattern for retrieving relevant canvas node IDs
 * given a transcript chunk and session context.
 *
 * Each ContextStage transforms/augments a scored candidate list.
 * The pipeline composes stages in order and returns the top-15 node IDs.
 */

// ============================================================================
// Shared input / output types
// ============================================================================

import type { DiagramStrategy } from '../structuring-strategy.interface';

export interface CanvasNode {
  id: string;
  data: { label: string; text?: string; type?: string };
}

export interface CanvasEdge {
  id: string;
  source: string;
  target: string;
}

export interface CanvasSnapshot {
  nodes: CanvasNode[];
  edges: CanvasEdge[];
}

export interface RetrievalSessionContext {
  /** Node IDs recently touched (from WorkingSetService) */
  recentActivity: string[];
  /** Sliding window of previous run reasoning summaries */
  reasoningHistory: string[];
  /** 0-based run index */
  runIndex: number;
  /** Previously detected diagram strategy */
  previousStrategy: DiagramStrategy | null;
}

/** A candidate node with an accumulated relevance score and its source stage. */
export interface ScoredCandidate {
  nodeId: string;
  score: number;
  /** #1127: Ordered list of stages that contributed to this candidate */
  sources: string[];
  /**
   * Per-stage score contributions for debug logging (#1105).
   * Keys: 'workingSet' | 'bm25' | 'pronoun' | 'vector'
   */
  debug?: Record<string, number>;
}

/** Input passed to each stage. Immutable except for `candidates`. */
export interface StageInput {
  transcript: string;
  canvas: CanvasSnapshot;
  sessionCtx: RetrievalSessionContext;
  /** Accumulated candidates from previous stages */
  candidates: ScoredCandidate[];
}

/** Output of a single stage — may add, remove, or re-score candidates. */
export interface StageOutput {
  candidates: ScoredCandidate[];
}

// ============================================================================
// Stage interface
// ============================================================================

export interface ContextStage {
  /** Human-readable name (used in logs and reports) */
  readonly name: string;
  /** When false the stage is bypassed entirely */
  readonly enabled: boolean;
  process(input: StageInput): Promise<StageOutput>;
}
