/**
 * VectorRerankStage (#1105) — Phase 1b
 *
 * Re-ranks candidate nodes using dense vector cosine similarity.
 * Also performs semantic discovery: adds canvas nodes whose cosine similarity
 * to the transcript chunk exceeds SIM_THRESHOLD, even if BM25 scored them 0.
 * This closes the gap for long-distance and demonstrative samples.
 *
 * Scoring:
 *   final = VECTOR_WEIGHT × cosine_sim + PRIOR_WEIGHT × (prior / max_prior)
 *
 * Disabled (pass-through) when:
 *   - enabled=false (MEETING_CONTEXT_SEMANTIC_RERANKING_ENABLED=false)
 *   - embedding provider is not available (no API key)
 *   - provider returns empty vector for the transcript chunk
 */

import {
  ContextStage,
  StageInput,
  StageOutput,
  ScoredCandidate,
} from '../context-retrieval.interface';
import { EmbeddingProvider } from '../../embedding/embedding-provider.interface';
import { EmbeddingCacheService } from '../../embedding/embedding-cache.service';

const VECTOR_WEIGHT = 0.7;
const PRIOR_WEIGHT = 0.3;
/** Minimum cosine similarity for semantic discovery of nodes not in candidate set */
const SIM_THRESHOLD = 0.35;

import { cosineSim } from '../util/vector-math';
import { buildNodeTexts } from '../util/node-text';

export class VectorRerankStage implements ContextStage {
  readonly name = 'VectorRerankStage';
  readonly enabled: boolean;

  constructor(
    private readonly provider: EmbeddingProvider,
    private readonly cache: EmbeddingCacheService,
    enabled: boolean,
  ) {
    this.enabled = enabled && provider.isAvailable();
  }

  async process(input: StageInput): Promise<StageOutput> {
    const { transcript, canvas } = input;

    // 1. Embed the transcript chunk (no cache — fresh each call)
    const queryVec = await this.provider.embed(transcript);
    if (!queryVec.length) {
      // Provider returned empty vector — no-op
      return { candidates: input.candidates };
    }

    // 2. Build node text strings
    const nodeTexts = buildNodeTexts(canvas.nodes);

    // 3. Batch-fetch embeddings (cache-first)
    const nodeVecs = await this.cache.getOrComputeBatch(nodeTexts, this.provider);

    // 4. Compute cosine similarity for all nodes
    const simScores = new Map<string, number>();
    canvas.nodes.forEach((n, i) => {
      const nodeVec = nodeVecs[i];
      if (nodeVec) simScores.set(n.id, cosineSim(queryVec, nodeVec));
    });

    // 5. Normalize prior scores to [0, 1]
    const maxPrior = input.candidates.reduce((m, c) => Math.max(m, c.score), 0);

    // 6. Merge: re-score existing candidates + discover new semantic hits
    const existing = new Map<string, ScoredCandidate>(
      input.candidates.map(c => [c.nodeId, { ...c }]),
    );

    for (const node of canvas.nodes) {
      const sim = simScores.get(node.id) ?? 0;
      const priorNorm = maxPrior > 0 ? (existing.get(node.id)?.score ?? 0) / maxPrior : 0;
      const combined = VECTOR_WEIGHT * sim + PRIOR_WEIGHT * priorNorm;

      if (existing.has(node.id)) {
        // Re-score existing candidate
        const c = existing.get(node.id)!;
        c.score = combined;
        // #1127: Clean append — no more string replace hack
        if (!c.sources.includes('Vector')) c.sources.push('Vector');
        c.debug = { ...(c.debug ?? {}), vector: parseFloat(sim.toFixed(4)) };
      } else if (sim >= SIM_THRESHOLD) {
        // Semantic discovery: node not found by prior stages but semantically relevant
        existing.set(node.id, {
          nodeId: node.id,
          score: VECTOR_WEIGHT * sim,
          sources: ['VectorRerankStage'],
          debug: { vector: parseFloat(sim.toFixed(4)) },
        });
      }
    }

    return { candidates: Array.from(existing.values()) };
  }
}
