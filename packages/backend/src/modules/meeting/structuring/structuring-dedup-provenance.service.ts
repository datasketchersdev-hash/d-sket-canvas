/**
 * NodeDedupProvenanceService (#1144)
 *
 * Stage inserted into the structuring pipeline AFTER the LLM produces
 * StructuringResult.additions and BEFORE layout is applied.
 *
 * For each node addition, cosine similarity is computed against every
 * existing canvas node.  When the best match exceeds NODE_DEDUP_SIM_THRESHOLD
 * (default 0.92), the addition is NOT created as a new node but is merged
 * into the existing one:
 *
 *   - addition removed from result.additions
 *   - modification appended to result.modifications with provenance updates:
 *       mentionCount, firstMentionedAt, lastMentionedAt, mentions[], summary
 *   - summary regenerated once via claude-haiku (LLM mini call)
 *
 * Graceful degradation:
 *   - Embedding provider unavailable (no API key) → dedup skipped, result unchanged
 *   - LLM summary call fails → fallback: existing text + " / " + snippet
 *   - Empty existing node pool → no candidates, no dedup possible
 *
 * Environment variables:
 *   NODE_DEDUP_SIM_THRESHOLD   — cosine similarity threshold (default 0.92)
 *   NODE_DEDUP_SUMMARY_MODEL   — Anthropic model for summary regeneration
 *                                (default claude-haiku-4-5-20251001)
 *   NODE_DEDUP_ENABLED         — master switch (default true)
 */

import { Injectable, Inject, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { EmbeddingProvider, EMBEDDING_PROVIDER } from './embedding/embedding-provider.interface';
import { EmbeddingCacheService } from './embedding/embedding-cache.service';
import { AnthropicStructuringProvider } from './anthropic-structuring.provider';
import { StructuringResult } from './structuring-strategy.interface';
import { cosineSim } from './context-retrieval/util/vector-math';

// ─── Provenance types ─────────────────────────────────────────────────────────

/** A single mention of an existing node that was triggered by a new transcript chunk. */
export interface NodeMention {
  /** Structuring run index (0-based) at which this mention occurred. */
  round: number;
  /** Up to 200-character snippet of the transcript chunk that caused the merge. */
  snippet: string;
  /** Unix timestamp (ms) of the merge event. */
  ts: number;
}

/** Provenance fields stored in the canvas node's update payload. */
export interface NodeProvenance {
  mentionCount: number;
  firstMentionedAt: number;
  lastMentionedAt: number;
  mentions: NodeMention[];
  /** LLM-generated merged summary (or fallback concatenation). */
  summary?: string;
}

// ─── Convenience types ────────────────────────────────────────────────────────

type _StructuringAddition = StructuringResult['additions'][number];
type StructuringModification = StructuringResult['modifications'][number];

// ─── Text extraction helpers ──────────────────────────────────────────────────

/**
 * Extract searchable text from a canvas node (unknown shape from canvas state).
 * Canvas nodes may be raw CanvasNode entities (with `text`) or context-retrieval
 * CanvasSnapshot nodes (with `data.label`).
 */
function existingNodeText(node: unknown): string {
  const n = node as Record<string, unknown>;
  const data = n.data as Record<string, unknown> | undefined;
  return [
    typeof n.text === 'string' ? n.text : '',
    typeof n.label === 'string' ? n.label : '',
    data && typeof data.label === 'string' ? data.label : '',
    data && typeof data.text === 'string' ? data.text : '',
  ]
    .filter(Boolean)
    .join(' ')
    .trim();
}

/**
 * Extract searchable text from a StructuringResult addition's data payload.
 * LLM may use any of label / text / title for the node's display content.
 */
function additionText(data: Record<string, unknown>): string {
  return [
    typeof data.label === 'string' ? data.label : '',
    typeof data.text === 'string' ? data.text : '',
    typeof data.title === 'string' ? data.title : '',
  ]
    .filter(Boolean)
    .join(' ')
    .trim();
}

// ─── Service ──────────────────────────────────────────────────────────────────

@Injectable()
export class NodeDedupProvenanceService {
  private readonly logger = new Logger(NodeDedupProvenanceService.name);

  private readonly threshold: number;
  private readonly enabled: boolean;

  constructor(
    @Inject(EMBEDDING_PROVIDER) private readonly embeddingProvider: EmbeddingProvider,
    private readonly embeddingCache: EmbeddingCacheService,
    private readonly configService: ConfigService,
    private readonly structuringProvider: AnthropicStructuringProvider,
  ) {
    this.threshold = parseFloat(this.configService.get<string>('NODE_DEDUP_SIM_THRESHOLD', '0.85'));
    this.enabled =
      this.configService.get<string>('NODE_DEDUP_ENABLED', 'true') !== 'false' &&
      this.embeddingProvider.isAvailable();

    if (this.enabled) {
      this.logger.log(
        `NodeDedupProvenanceService enabled: threshold=${this.threshold}, ` +
          `summaryModel=${this.structuringProvider.getModelName()}`,
      );
    } else {
      this.logger.log(
        'NodeDedupProvenanceService disabled ' +
          `(enabled=${this.configService.get('NODE_DEDUP_ENABLED', 'true')}, ` +
          `embeddingAvailable=${this.embeddingProvider.isAvailable()})`,
      );
    }
  }

  /**
   * Apply node dedup-with-provenance to a raw StructuringResult.
   *
   * @param result          - Raw result from LLM structuring
   * @param existingNodes   - Current canvas nodes (AI-created subset)
   * @param transcriptChunk - Transcript text that triggered this structuring run
   * @param round           - Structuring run index (used in NodeMention.round)
   * @returns Updated StructuringResult with duplicates converted to modifications
   */
  async apply(
    result: StructuringResult,
    existingNodes: unknown[],
    transcriptChunk: string,
    round: number,
  ): Promise<StructuringResult> {
    if (!this.enabled) return result;

    const nodeAdditions = result.additions.filter(a => a.type === 'node');
    if (!nodeAdditions.length || !existingNodes.length) return result;

    const ts = Date.now();
    const snippet = transcriptChunk.slice(0, 200);

    // ── 1. Build text corpora ──────────────────────────────────────────────────
    const existingTexts = existingNodes.map(existingNodeText);
    const newTexts = nodeAdditions.map(a => additionText(a.data));

    // Filter out empty texts to avoid embedding blank strings
    const nonEmptyExisting = existingTexts
      .map((t, i) => ({ text: t, idx: i }))
      .filter(e => e.text.length > 0);

    if (!nonEmptyExisting.length) return result;

    // ── 2. Batch embed (cache-first) ───────────────────────────────────────────
    let existingVecs: number[][];
    let newVecs: number[][];
    try {
      [existingVecs, newVecs] = await Promise.all([
        this.embeddingCache.getOrComputeBatch(
          nonEmptyExisting.map(e => e.text),
          this.embeddingProvider,
        ),
        this.embeddingCache.getOrComputeBatch(newTexts, this.embeddingProvider),
      ]);
    } catch (err) {
      this.logger.warn(
        `NodeDedupProvenance: embedding failed — skipping dedup: ${
          err instanceof Error ? err.message : String(err)
        }`,
      );
      return result;
    }

    // ── 3. Match each new node against existing nodes ─────────────────────────
    const dedupAdditionIds = new Set<string>();
    const provenanceMods: StructuringModification[] = [];

    for (let ni = 0; ni < nodeAdditions.length; ni++) {
      const newVec = newVecs[ni];
      if (!newVec?.length) continue; // embedding failed for this text

      let bestSim = -1;
      let bestExistingIdx = -1;

      for (let ei = 0; ei < nonEmptyExisting.length; ei++) {
        const existingVec = existingVecs[ei];
        if (!existingVec?.length) continue;

        const sim = cosineSim(newVec, existingVec);
        if (sim > bestSim) {
          bestSim = sim;
          bestExistingIdx = ei;
        }
      }

      if (bestSim < this.threshold || bestExistingIdx < 0) continue;

      // ── Merge: convert addition → modification ──────────────────────────────
      const addition = nodeAdditions[ni];
      const bestExisting = nonEmptyExisting[bestExistingIdx];
      if (!addition || !bestExisting) continue;
      this.logger.debug(
        `[round=${round}] NodeDedup: "${newTexts[ni]?.slice(0, 60)}" merged into ` +
        `"${bestExisting.text.slice(0, 60)}" (sim=${bestSim.toFixed(3)}, threshold=${this.threshold})`,
      );

      const existingNodeOrigIdx = bestExisting.idx;
      const existingNode = existingNodes[existingNodeOrigIdx] as Record<string, unknown>;
      const existingId = typeof existingNode.id === 'string' ? existingNode.id : undefined;

      if (!existingId) {
        this.logger.warn(`NodeDedupProvenance: existing node has no id — skipping merge`);
        continue;
      }

      this.logger.log(
        `NodeDedupProvenance: dedup addition="${addition.id}" → existing="${existingId}" ` +
          `(sim=${bestSim.toFixed(3)}, round=${round})`,
      );

      // Read existing provenance (may not exist on first merge)
      const existingMentionCount = Number(existingNode.mentionCount ?? 0);
      const existingFirstMentionedAt = Number(existingNode.firstMentionedAt ?? ts);
      const existingMentions: NodeMention[] = Array.isArray(existingNode.mentions)
        ? (existingNode.mentions as NodeMention[])
        : [];

      const newMention: NodeMention = { round, snippet, ts };
      const provenance: NodeProvenance = {
        mentionCount: existingMentionCount + 1,
        firstMentionedAt: existingFirstMentionedAt,
        lastMentionedAt: ts,
        mentions: [...existingMentions, newMention],
      };

      // Regenerate summary via LLM (best-effort)
      const existingText = bestExisting.text;
      const newText = newTexts[ni];
      if (!newText) continue;
      provenance.summary = await this.regenerateSummary(existingText, newText, snippet);

      provenanceMods.push({
        id: existingId,
        updates: { ...provenance, sourceTranscriptIds: addition.data.sourceTranscriptIds },
      });
      dedupAdditionIds.add(addition.id);
    }

    if (!dedupAdditionIds.size) return result; // nothing was deduped

    // ── 4. Return cleaned result ───────────────────────────────────────────────
    return {
      ...result,
      additions: result.additions.filter(a => !dedupAdditionIds.has(a.id)),
      modifications: [...result.modifications, ...provenanceMods],
    };
  }

  // ─── LLM summary helper ──────────────────────────────────────────────────────

  /**
   * Ask the structuring provider to produce a 1-2 sentence merged summary.
   * Returns a simple concatenation fallback when the provider is unavailable
   * or the call fails.
   */
  private async regenerateSummary(
    existingText: string,
    newText: string,
    snippet: string,
  ): Promise<string> {
    const prompt =
      `Existing node: "${existingText}"\n` +
      `New mention: "${newText}"\n` +
      `Transcript context: "${snippet.slice(0, 300)}"\n\n` +
      `Write a concise 1-2 sentence summary that combines the existing node content ` +
      `with the new mention. Preserve the original language of the content.`;

    try {
      const text = await this.structuringProvider.generateText('', prompt, 200);
      return text.trim() || `${existingText} / ${newText}`;
    } catch (err) {
      this.logger.warn(
        `NodeDedupProvenance: summary LLM call failed — using fallback: ${
          err instanceof Error ? err.message : String(err)
        }`,
      );
      return `${existingText} / ${newText}`;
    }
  }
}
