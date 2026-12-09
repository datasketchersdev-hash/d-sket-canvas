/**
 * StructuringService (#1087 Phase 0)
 *
 * Thin coordinator that implements StructuringStrategy and delegates
 * all LLM-specific work to the injected StructuringProvider.
 *
 * Previously contained Anthropic/OpenAI SDK calls directly (#919).
 * Those were extracted into AnthropicStructuringProvider to allow
 * future provider swapping (Router, Gemini, …) without touching this class.
 */

import { Inject, Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  StructuringResult,
  StructuringStrategy,
  StructuringContext,
} from './structuring-strategy.interface';
import { STRUCTURING_PROVIDER, StructuringProvider } from './structuring-provider.interface';
import type { MeetingTurn } from '../../../entities/canvas.entity';

@Injectable()
export class StructuringService implements StructuringStrategy {
  readonly name = 'claude-structuring';

  private readonly logger = new Logger(StructuringService.name);
  /** Phase 2-A feature flag — false degrades to V1 (no context passed) */
  private readonly v2Enabled: boolean;

  constructor(
    @Inject(STRUCTURING_PROVIDER) private readonly provider: StructuringProvider,
    private readonly configService: ConfigService,
  ) {
    this.v2Enabled = this.configService.get<string>('STRUCTURING_V2_ENABLED', 'true') !== 'false';
    this.logger.log(
      `StructuringService initialised: provider=${provider.getModelName()}, v2=${this.v2Enabled}`,
    );
  }

  /**
   * Analyse a transcript chunk and return canvas delta operations.
   * Delegates to the configured StructuringProvider.
   */
  async structurize(
    transcriptChunk: string,
    existingNodes: unknown[],
    existingEdges: unknown[],
    speakerColor?: string,
    byok?: { apiKey: string; provider: 'anthropic' | 'openai' },
    mindmapMode?: boolean,
    context?: StructuringContext,
    language?: string,
    turns?: MeetingTurn[],
  ): Promise<StructuringResult> {
    // V1 omits graph context while keeping the session's language instruction.
    const effectiveContext = this.v2Enabled ? context : undefined;
    return this.provider.structurize(
      transcriptChunk,
      existingNodes,
      existingEdges,
      speakerColor,
      byok,
      mindmapMode,
      effectiveContext,
      language ?? context?.language,
      ...(turns?.length ? [turns] : []),
    );
  }
}
