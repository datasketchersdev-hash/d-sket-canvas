/**
 * Structuring Strategy Interface
 *
 * Defines the contract for strategies that convert meeting transcript chunks
 * into canvas diagram operations (additions, modifications, removals).
 */

/** Diagram strategy types detected by structuring. */
import type { MeetingTurn } from '../../../entities/canvas.entity';
export type DiagramStrategy = 'mindmap' | 'flowchart' | 'hybrid' | 'decision-tree';

/** Valid diagram strategy values (for runtime validation). */
export const VALID_STRATEGIES: readonly DiagramStrategy[] = [
  'mindmap',
  'flowchart',
  'hybrid',
  'decision-tree',
] as const;

/**
 * Result of a structuring operation.
 * Describes the delta to apply to the current canvas state.
 */
export interface StructuringResult {
  /** New nodes/edges to add to the canvas */
  additions: { id: string; type: 'node' | 'edge'; data: Record<string, unknown> }[];
  /** Existing nodes/edges to update */
  modifications: { id: string; updates: Record<string, unknown> }[];
  /** IDs of nodes/edges to remove */
  removals: string[];
  /** Strategy detected from content analysis */
  detectedStrategy: DiagramStrategy;
  /** AI reasoning text (extracted for reasoning chain) */
  reasoning?: string | undefined;
  /** Last transcript id the AI considers stably processed. Used as a resume cursor. */
  processedUntilTranscriptId?: string | undefined;
  /** Last meeting elapsed ms the AI considers stably processed. Used as a resume cursor. */
  processedUntilMs?: number | undefined;
  /** Optional visual commit action for this run. */
  commitAction?: 'create' | 'update' | 'merge' | 'ignore' | 'pending' | undefined;
  /** Pending facts retained when context is incomplete or confidence is low. */
  pendingFacts?: Record<string, unknown>[] | undefined;
}

/**
 * Context passed to structuring for progressive/contextual generation.
 * Built by StructuringContextService (Phase 1-A) or pipeline.
 */
export interface StructuringContext {
  sessionId: string;
  runIndex: number;
  compressedTree: string;
  reasoningHistory: string[];
  previousStrategy: DiagramStrategy | null;
  totalNodeCount: number;
  totalEdgeCount: number;
  /** BCP-47 language code from MeetingSession (e.g. 'ko', 'en', 'ja', 'zh'). */
  language?: string | undefined;
  /**
   * Node IDs retrieved by ContextRetrievalPipeline (Lex-first Hybrid, #1104).
   * Injected into the [Attachment Candidates] prompt block so the LLM can
   * reference specific nodes by label when modifying or linking.
   */
  attachmentCandidates?: string[] | undefined;
  /** Read-only overlap context from previous transcript segments. */
  overlapContext?: string | undefined;
  /** Visual commit debounce/pending policy for live meeting tree updates. */
  visualCommitPolicy?: {
    debounceMs: number;
    overlapWindowMs: number;
    overlapSegmentLimit: number;
  } | undefined;
}

/**
 * Strategy for converting transcript chunks into canvas operations.
 */
export interface StructuringStrategy {
  /** Unique name identifying this strategy */
  readonly name: string;

  /**
   * Analyse a transcript chunk and produce canvas delta operations.
   *
   * @param transcriptChunk  - Raw STT text segment to analyse
   * @param existingNodes    - Current canvas nodes (for context)
   * @param existingEdges    - Current canvas edges (for context)
   * @param speakerColor     - Optional hex colour of the current speaker
   * @param byok             - Optional BYOK key + provider; if provided, used instead of system key
   * @param mindmapMode      - Force mindmap output mode
   * @param context          - Progressive structuring context (reasoning chain, runIndex, etc.)
   * @param language         - Saved meeting language for generated labels
   */
  structurize(
    transcriptChunk: string,
    existingNodes: unknown[],
    existingEdges: unknown[],
    speakerColor?: string,
    byok?: { apiKey: string; provider: 'anthropic' | 'openai' },
    mindmapMode?: boolean,
    context?: StructuringContext,
    language?: string,
    turns?: MeetingTurn[],
  ): Promise<StructuringResult>;
}
