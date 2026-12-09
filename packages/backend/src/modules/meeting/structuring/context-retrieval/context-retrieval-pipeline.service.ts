/**
 * ContextRetrievalPipelineService (#1104 + #1105)
 *
 * Sequential pipeline for meeting context retrieval.
 * Composes ContextStage instances in order; each stage may add, re-score,
 * or boost candidates. Returns top-5 node IDs by final score.
 *
 * Pipeline stages:
 *   1. WorkingSetStage       — recency-first injection
 *   2. BM25Stage             — lexical keyword scoring
 *   3. PronounFallbackStage  — demonstrative boost
 *   4. VectorRerankStage     — semantic re-rank (disabled by default, env flag)
 *
 * Feature flags:
 *   MEETING_CONTEXT_LEX_FIRST_ENABLED          — master switch (default: true)
 *   MEETING_CONTEXT_SEMANTIC_RERANKING_ENABLED — VectorRerank (default: false)
 */

import { Inject, Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  CanvasSnapshot,
  RetrievalSessionContext,
  ScoredCandidate,
  ContextStage,
} from './context-retrieval.interface';
import { MeetingContextWorkingSetService } from './working-set.service';
import { BM25IndexService } from './bm25-index.service';
import { PronounFallbackService } from './pronoun-fallback.service';
import { WorkingSetStage } from './stages/working-set.stage';
import { BM25Stage } from './stages/bm25.stage';
import { PronounFallbackStage } from './stages/pronoun-fallback.stage';
import { VectorRerankStage } from './stages/vector-rerank.stage';
import { EMBEDDING_PROVIDER, EmbeddingProvider } from '../embedding/embedding-provider.interface';
import { EmbeddingCacheService } from '../embedding/embedding-cache.service';
import { hashUserInput } from '../../../../common/utils/logger-mask.util';

const MAX_RESULTS = 5;

@Injectable()
export class ContextRetrievalPipelineService {
  private readonly logger = new Logger(ContextRetrievalPipelineService.name);
  private readonly lexFirstEnabled: boolean;
  private readonly semanticEnabled: boolean;

  constructor(
    private readonly workingSetService: MeetingContextWorkingSetService,
    private readonly bm25Service: BM25IndexService,
    private readonly pronounService: PronounFallbackService,
    private readonly embeddingCache: EmbeddingCacheService,
    @Inject(EMBEDDING_PROVIDER) private readonly embeddingProvider: EmbeddingProvider,
    private readonly configService: ConfigService,
  ) {
    this.lexFirstEnabled =
      this.configService.get<string>('MEETING_CONTEXT_LEX_FIRST_ENABLED', 'true') !== 'false';
    this.semanticEnabled =
      this.configService.get<string>('MEETING_CONTEXT_SEMANTIC_RERANKING_ENABLED', 'false') ===
      'true';

    this.logger.log(
      `ContextRetrievalPipeline: lexFirst=${this.lexFirstEnabled}` +
        `, semantic=${this.semanticEnabled}, provider=${embeddingProvider.getModelName()}, available=${embeddingProvider.isAvailable()}`,
    );
  }

  async retrieve(
    sessionId: string,
    transcript: string,
    canvas: CanvasSnapshot,
    sessionCtx: RetrievalSessionContext,
  ): Promise<string[]> {
    if (!this.lexFirstEnabled) return [];
    if (!canvas.nodes.length) return [];

    const start = Date.now();
    this.logger.debug(
      `[${sessionId}] retrieve start: transcript=${hashUserInput(transcript)} canvasNodes=${canvas.nodes.length}`,
    );

    const result = await this.runSequentialPipeline(sessionId, transcript, canvas, sessionCtx);

    this.logger.debug(
      `[${sessionId}] retrieve done: ${result.length}/${canvas.nodes.length} results in ${Date.now() - start}ms (semantic=${this.semanticEnabled})`,
    );

    return result;
  }

  private async runSequentialPipeline(
    sessionId: string,
    transcript: string,
    canvas: CanvasSnapshot,
    sessionCtx: RetrievalSessionContext,
  ): Promise<string[]> {
    const stages: ContextStage[] = [
      new WorkingSetStage(this.workingSetService, sessionId, true),
      new BM25Stage(this.bm25Service, true),
      new PronounFallbackStage(this.pronounService, this.workingSetService, sessionId, true),
      new VectorRerankStage(this.embeddingProvider, this.embeddingCache, this.semanticEnabled),
    ];

    return this.runStages(stages, sessionId, transcript, canvas, sessionCtx);
  }

  // Hybrid/RRF pipeline modes removed — sequential-only simplification.
  // VectorRerank remains available as an optional stage via SEMANTIC_RERANKING_ENABLED env.

  private async runStages(
    stages: ContextStage[],
    sessionId: string,
    transcript: string,
    canvas: CanvasSnapshot,
    sessionCtx: RetrievalSessionContext,
  ): Promise<string[]> {
    let candidates: ScoredCandidate[] = [];

    for (const stage of stages) {
      if (!stage.enabled) continue;
      const stageStart = Date.now();
      try {
        const result = await stage.process({ transcript, canvas, sessionCtx, candidates });
        candidates = result.candidates;
        this.logger.debug(
          `[${sessionId}] stage=${stage.name} done: candidates=${candidates.length} durationMs=${Date.now() - stageStart}`,
        );
      } catch (err) {
        this.logger.warn(
          `[${sessionId}] stage=${stage.name} failed (skipping): ${err instanceof Error ? err.message : String(err)}`,
        );
      }
    }

    const validIds = new Set(canvas.nodes.map(n => n.id));
    const sorted = candidates.filter(c => validIds.has(c.nodeId)).sort((a, b) => b.score - a.score);

    const seen = new Set<string>();
    const result: string[] = [];
    for (const c of sorted) {
      if (!seen.has(c.nodeId)) {
        seen.add(c.nodeId);
        result.push(c.nodeId);
        if (result.length >= MAX_RESULTS) break;
      }
    }

    // Debug log
    const breakdown = sorted
      .slice(0, result.length)
      .map(c => {
        const dbg = c.debug
          ? ' ' +
            Object.entries(c.debug)
              .map(([k, v]) => `${k}=${v.toFixed(3)}`)
              .join(' ')
          : '';
        return `  ${c.nodeId}(${c.score.toFixed(3)}) [${c.sources.join('+')}]${dbg}`;
      })
      .join('\n');
    this.logger.debug(`[${sessionId}] Pipeline scores:\n${breakdown}`);

    return result;
  }
}
