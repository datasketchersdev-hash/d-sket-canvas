/**
 * StructuringProvider Interface (#1087 Phase 0)
 *
 * Abstracts LLM-specific transcript structuring logic from StructuringService.
 * Mirrors the pattern used in modules/ai/providers/llm-provider.interface.ts,
 * making it possible to swap in a Router or alternative provider later.
 */

import { StructuringResult, StructuringContext } from './structuring-strategy.interface';
import type { MeetingTurn } from '../../../entities/canvas.entity';

/** DI injection token for StructuringProvider. */
export const STRUCTURING_PROVIDER = 'STRUCTURING_PROVIDER';

/**
 * Contract that any LLM-backed structuring provider must satisfy.
 *
 * Implementations are responsible for:
 *  - Prompt construction
 *  - LLM API calls (Anthropic / OpenAI / …)
 *  - JSON response parsing → StructuringResult
 *  - BYOK key routing
 */
export interface StructuringProvider {
  /**
   * Convert a meeting transcript chunk into canvas delta operations.
   *
   * @param transcriptChunk  Raw STT text to analyse
   * @param existingNodes    Current canvas nodes (for context)
   * @param existingEdges    Current canvas edges (for context)
   * @param speakerColor     Optional speaker hex colour
   * @param byok             BYOK key override (skips system key)
   * @param mindmapMode      Force mindmap output
   * @param context          Progressive structuring context (reasoning chain, runIndex, …)
   * @param language         Saved meeting language for generated labels, independent of context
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

  /** Static credit cost per structuring call (used by pipeline for accounting). */
  estimateCredits(): number;

  /** Primary model identifier (e.g. "claude-haiku-4-5-20251001"). */
  getModelName(): string;
}
