/**
 * WorkingSetStage (#1104)
 *
 * Injects recently-active node IDs into the candidate list.
 * Score: RECENCY_BASE_SCORE (always higher than raw BM25 to ensure
 * recently touched nodes are surfaced even when not lexically matched).
 */

import { ContextStage, StageInput, StageOutput } from '../context-retrieval.interface';
import { MeetingContextWorkingSetService } from '../working-set.service';

const RECENCY_BASE_SCORE = 5.0;

export class WorkingSetStage implements ContextStage {
  readonly name = 'WorkingSetStage';
  readonly enabled: boolean;

  constructor(
    private readonly workingSetService: MeetingContextWorkingSetService,
    private readonly sessionId: string,
    enabled: boolean,
  ) {
    this.enabled = enabled;
  }

  async process(input: StageInput): Promise<StageOutput> {
    // minutes defaults to ttlMinutes from env (MEETING_CONTEXT_WORKING_SET_TTL_MINUTES)
    const recentIds = await this.workingSetService.getRecent(this.sessionId);

    if (!recentIds.length) return { candidates: input.candidates };

    const existing = new Map(input.candidates.map(c => [c.nodeId, c]));
    const validNodeIds = new Set(input.canvas.nodes.map(n => n.id));

    for (const id of recentIds) {
      if (!validNodeIds.has(id)) continue; // node may have been removed

      if (existing.has(id)) {
        const c = existing.get(id)!;
        c.score += RECENCY_BASE_SCORE;
        if (!c.sources.includes('WorkingSet')) c.sources.push('WorkingSet');
      } else {
        existing.set(id, { nodeId: id, score: RECENCY_BASE_SCORE, sources: [this.name] });
      }
    }

    return { candidates: Array.from(existing.values()) };
  }
}
