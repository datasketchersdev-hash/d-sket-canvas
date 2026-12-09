/**
 * BM25Stage (#1104)
 *
 * Scores canvas nodes against the transcript chunk using BM25.
 * Merges scores into the candidate list (additive — prior stage scores preserved).
 */

import { ContextStage, StageInput, StageOutput } from '../context-retrieval.interface';
import { BM25IndexService } from '../bm25-index.service';

export class BM25Stage implements ContextStage {
  readonly name = 'BM25Stage';
  readonly enabled: boolean;

  constructor(
    private readonly bm25: BM25IndexService,
    enabled: boolean,
  ) {
    this.enabled = enabled;
  }

  async process(input: StageInput): Promise<StageOutput> {
    const hits = this.bm25.search(input.canvas.nodes, input.transcript, 15);
    if (!hits.length) return { candidates: input.candidates };

    const existing = new Map(input.candidates.map(c => [c.nodeId, c]));

    for (const hit of hits) {
      if (existing.has(hit.nodeId)) {
        const c = existing.get(hit.nodeId)!;
        c.score += hit.score;
        if (!c.sources.includes('BM25')) c.sources.push('BM25');
      } else {
        existing.set(hit.nodeId, { nodeId: hit.nodeId, score: hit.score, sources: [this.name] });
      }
    }

    return { candidates: Array.from(existing.values()) };
  }
}
