/**
 * PronounFallbackStage (#1104)
 *
 * When demonstrative/anaphoric pronouns are detected in the transcript
 * (e.g. "그거", "아까 말한", "that one"), boosts recently-active nodes
 * since the speaker is likely referring to something they just worked on.
 *
 * Only activates when PronounFallbackService.detect() returns detected=true.
 */

import { ContextStage, StageInput, StageOutput } from '../context-retrieval.interface';
import { PronounFallbackService } from '../pronoun-fallback.service';
import { MeetingContextWorkingSetService } from '../working-set.service';

const PRONOUN_BOOST = 3.0;

export class PronounFallbackStage implements ContextStage {
  readonly name = 'PronounFallbackStage';
  readonly enabled: boolean;

  constructor(
    private readonly pronounService: PronounFallbackService,
    private readonly workingSetService: MeetingContextWorkingSetService,
    private readonly sessionId: string,
    enabled: boolean,
  ) {
    this.enabled = enabled;
  }

  async process(input: StageInput): Promise<StageOutput> {
    const detection = this.pronounService.detect(input.transcript);
    if (!detection.detected) return { candidates: input.candidates };

    // Fetch recent activity (wider window for demonstratives — up to 10 min)
    const recentIds = await this.workingSetService.getRecent(this.sessionId, 10, 10);
    if (!recentIds.length) return { candidates: input.candidates };

    const existing = new Map(input.candidates.map(c => [c.nodeId, c]));
    const validNodeIds = new Set(input.canvas.nodes.map(n => n.id));

    for (const id of recentIds) {
      if (!validNodeIds.has(id)) continue;

      if (existing.has(id)) {
        const c = existing.get(id)!;
        c.score += PRONOUN_BOOST;
        if (!c.sources.includes('Pronoun')) c.sources.push('Pronoun');
      } else {
        existing.set(id, { nodeId: id, score: PRONOUN_BOOST, sources: [this.name] });
      }
    }

    return { candidates: Array.from(existing.values()) };
  }
}
