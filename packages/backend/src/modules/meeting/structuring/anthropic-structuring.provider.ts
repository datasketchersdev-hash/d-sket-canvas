/**
 * AnthropicStructuringProvider (#1087 Phase 0)
 *
 * Implements StructuringProvider using a dedicated OpenAI-compatible endpoint,
 * An operator-configured meeting model. Prompt construction, LLM API calls, and
 * JSON parsing are encapsulated here so StructuringService becomes a
 * thin coordinator.
 *
 * Extracted from StructuringService (#919) without behavioural changes.
 */

import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { operatorEndpoint, operatorFetch } from '../../../common/config/operator-endpoint';
import Anthropic from '@anthropic-ai/sdk';
import OpenAI from 'openai';
import {
  buildStructuringSystemPrompt,
  buildLanguageInstruction,
} from './prompts/structuring-templates';
import {
  StructuringResult,
  StructuringContext,
  DiagramStrategy,
  VALID_STRATEGIES,
} from './structuring-strategy.interface';
import { StructuringProvider } from './structuring-provider.interface';
import { MEETING_CREDIT_CONFIG } from '../meeting-credit.config';
import type { MeetingTurn } from '../../../entities/canvas.entity';
import { DISCUSSION_PROMPT, discussionResult, transcriptForModel } from './meeting-turns';
import { isRecord } from '../../../common/guards/type-guards';

/** Maps BCP-47 codes to human-readable language names for the AI prompt. */
const LANGUAGE_NAMES: Record<string, string> = {
  ko: '한국어',
  en: 'English',
  ja: '日本語',
  zh: '中文',
};

/** Compact summary of a node sent to the LLM to stay within token budget. */
interface NodeSummary {
  id: string;
  type?: string | undefined;
  label?: string | undefined;
  text?: string | undefined;
}

/** Resolved AI provider with its client instance. */
interface ResolvedProvider {
  provider: 'anthropic' | 'openai';
  anthropic: Anthropic | null;
  openai: OpenAI | null;
  modelId?: string;
}

@Injectable()
export class AnthropicStructuringProvider implements StructuringProvider {
  private readonly logger = new Logger(AnthropicStructuringProvider.name);

  private client: Anthropic | null = null;
  private openaiClient: OpenAI | null = null;
  // undefined keeps legacy routing, while null indicates an unusable explicit endpoint.
  private readonly dedicatedOpenai: ResolvedProvider | null | undefined;
  private dedicatedAgendaSchemaUnsupported = false;
  private readonly modelId: string;

  constructor(private readonly configService: ConfigService) {
    const key = this.configService.get<string>('MEETING_STRUCTURING_ANTHROPIC_API_KEY')?.trim();
    const endpoint = operatorEndpoint(this.configService.get<string>('MEETING_STRUCTURING_ANTHROPIC_BASE_URL'));
    this.modelId = this.configService.get<string>('MEETING_STRUCTURING_MODEL', 'claude-haiku-4-5-20251001');
    if (key && endpoint) {
      this.client = new Anthropic({ apiKey: key, baseURL: endpoint, timeout: 30_000, fetch: operatorFetch });
    }
    this.dedicatedOpenai = this.createDedicatedOpenai();

  }

  // ============================================================================
  // StructuringProvider implementation
  // ============================================================================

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
    const resolved = this.resolveProvider(byok);
    if (!resolved) {
      throw new Error('No meeting structuring model is configured');
    }

    const nodeSummaries = this.summariseNodes(existingNodes);
    const responseLanguage = language?.trim() || context?.language;
    const topics = nodeSummaries.slice(-40);
    if (turns?.length && !mindmapMode) {
      const subjects = topics.map((node, i) => ({ ref: `N${i + 1}`, title: node.label }));
      const raw = await this.callProvider(resolved, `${DISCUSSION_PROMPT}\n${this.buildLanguageInstruction(responseLanguage)}`,
        `Existing topics: ${JSON.stringify(subjects)}\n${transcriptForModel('', turns)}`);
      if (!raw?.trim()) throw new Error('The meeting model returned no discussion topics');
      const json = raw.trim().replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, '');
      return discussionResult(JSON.parse(json), turns, topics, responseLanguage === 'ko' ? '회의 발언' : 'Discussion');
    }
    let prompt = this.buildPrompt(
      transcriptForModel(transcriptChunk, turns ?? []),
      nodeSummaries,
      existingEdges,
      speakerColor,
      context,
      responseLanguage,
    );
    if (topics.length) {
      prompt += '\n[Existing nodes: use these short refs for updates and edge endpoints]\n' +
        topics.map((node, index) => JSON.stringify({ ref: `N${index + 1}`, label: node.label, text: node.text?.slice(0, 180) })).join('\n');
    }

    try {
      const systemPrompt = mindmapMode
        ? this.buildDecisionTreeSystemPrompt(context, responseLanguage)
        : this.buildSystemPrompt(responseLanguage);

      const rawText = await this.callProvider(resolved, systemPrompt, prompt);
      if (!rawText?.trim()) throw new Error('The meeting structuring model returned an empty response');

      this.logger.debug(`structurize raw AI response (first 500): ${rawText.slice(0, 500)}`);
      const result = this.parseResult(rawText, mindmapMode ? 'decision-tree' : undefined);
      const ids = new Map(topics.map((node, index) => [`N${index + 1}`, node.id]));
      for (const update of result.modifications) update.id = ids.get(update.id) ?? update.id;
      for (const item of result.additions) {
        if (item.type !== 'edge') continue;
        for (const key of ['source', 'target', 'fromNode', 'toNode']) {
          const ref = item.data[key];
          if (typeof ref === 'string' && ids.has(ref)) item.data[key] = ids.get(ref);
        }
      }
      result.removals = result.removals.map(id => ids.get(id) ?? id);
      this.logger.debug(
        `structurize parsed: additions=${result.additions.length}, first=${JSON.stringify(result.additions[0])?.slice(0, 300)}`,
      );
      return result;
    } catch (error) {
      this.logger.error(
        `structurize ${resolved.provider} call failed: ${error instanceof Error ? error.message : String(error)}`,
      );
      throw error;
    }
  }

  estimateCredits(): number {
    return MEETING_CREDIT_CONFIG.structuringPerCall;
  }

  getModelName(): string {
    return this.modelId;
  }

  // ============================================================================
  // Provider resolution & API calls
  // ============================================================================

  private createDedicatedOpenai(): ResolvedProvider | null | undefined {
    const raw = this.configService.get<string>('MEETING_STRUCTURING_OPENAI_BASE_URL')?.trim();
    if (!raw) return undefined;
    const endpoint = operatorEndpoint(raw);
    const apiKey = this.configService.get<string>('MEETING_STRUCTURING_OPENAI_API_KEY')?.trim();
    const modelId = this.configService.get<string>('MEETING_STRUCTURING_LOCAL_MODEL')?.trim();
    if (!endpoint || !apiKey || !modelId) return null;
    const configuredTimeout = Number(this.configService.get<string>('MEETING_STRUCTURING_OPENAI_TIMEOUT_MS'));
    const timeout = Number.isInteger(configuredTimeout) && configuredTimeout >= 1_000 && configuredTimeout <= 300_000
      ? configuredTimeout
      : 30_000;
    return {
      provider: 'openai', anthropic: null,
      openai: new OpenAI({ apiKey, baseURL: endpoint, timeout, fetch: operatorFetch }),
      modelId,
    };
  }

  private resolveProvider(byok?: { apiKey: string; provider: 'anthropic' | 'openai' }): ResolvedProvider | null {
    if (byok) {
      if (byok.provider === 'anthropic') {
        const endpoint = operatorEndpoint(this.configService.get<string>('MEETING_STRUCTURING_ANTHROPIC_BYOK_BASE_URL'));
        return endpoint ? { provider: 'anthropic', anthropic: new Anthropic({
          apiKey: byok.apiKey, baseURL: endpoint, timeout: 30_000, fetch: operatorFetch,
        }), openai: null } : null;
      }
      const endpoint = operatorEndpoint(this.configService.get<string>('MEETING_STRUCTURING_OPENAI_BYOK_BASE_URL'));
      const modelId = this.configService.get<string>('MEETING_STRUCTURING_OPENAI_MODEL')?.trim();
      return endpoint && modelId ? { provider: 'openai', anthropic: null, openai: new OpenAI({
        apiKey: byok.apiKey, baseURL: endpoint, timeout: 30_000, fetch: operatorFetch,
      }), modelId } : null;
    }
    const option = this.configService.get<string>('MEETING_STRUCTURING_PROVIDER')?.trim();
    const anthropic: ResolvedProvider | null = this.client
      ? { provider: 'anthropic', anthropic: this.client, openai: null } : null;
    if (option === 'anthropic') return anthropic;
    if (option === 'openai') return this.dedicatedOpenai ?? null;
    if (option || this.dedicatedOpenai === null || (anthropic && this.dedicatedOpenai)) return null;
    return anthropic ?? this.dedicatedOpenai ?? null;
  }

  private async callProvider(
    resolved: ResolvedProvider,
    systemPrompt: string,
    userPrompt: string,
    maxTokens = 2048,
    responseSchema?: Record<string, unknown>,
  ): Promise<string | null> {
    if (resolved.provider === 'anthropic' && resolved.anthropic) {
      const message = await resolved.anthropic.messages.create({
        model: this.modelId,
        max_tokens: maxTokens,
        messages: [{ role: 'user', content: userPrompt }],
        system: systemPrompt,
      });
      return this.extractText(message);
    }

    if (resolved.provider === 'openai' && resolved.openai) {
      if (!resolved.modelId) throw new Error('Configure the selected meeting model ID');
      const completion = await resolved.openai.chat.completions.create({
        model: resolved.modelId,
        response_format: responseSchema
          ? { type: 'json_schema', json_schema: { name: 'meeting_agenda', strict: true, schema: responseSchema } }
          : { type: 'json_object' },
        messages: [
          { role: 'system', content: systemPrompt },
          { role: 'user', content: userPrompt },
        ],
        max_tokens: maxTokens,
      });
      return completion.choices[0]?.message?.content ?? '';
    }

    return null;
  }

  // ============================================================================
  // Prompt builders
  // ============================================================================

  // #1142-4: Delegate to shared structuring-templates.ts
  private buildLanguageInstruction(language?: string): string {
    return buildLanguageInstruction(language);
  }

  private buildSystemPrompt(language?: string): string {
    return buildStructuringSystemPrompt(language);
  }

  private buildPrompt(
    transcriptChunk: string,
    nodeSummaries: NodeSummary[],
    existingEdges: unknown[],
    speakerColor?: string,
    context?: StructuringContext,
    language?: string,
  ): string {
    const colorHint = speakerColor
      ? `\nSpeaker color (use for new nodes if appropriate): ${speakerColor}`
      : '';

    // Phase 2-B: Reasoning History removed — runIndex + previousStrategy in Session Info
    // provides sufficient continuity without ~100 extra tokens per call.
    const reasoningSection = '';

    // Phase 3-A: Session info with run index, strategy, and language
    let sessionInfo = '';
    if (context) {
      const langHint = language
        ? `, Language: ${LANGUAGE_NAMES[language] ?? language}`
        : '';
      sessionInfo = `\n[Session Info] Run #${context.runIndex + 1}, Strategy: ${context.previousStrategy ?? 'auto-detect'}${langHint}`;
    }

    // Phase 2-A: Use compressed tree when available (V2), fall back to raw JSON (V1)
    let canvasSection: string;
    if (context?.compressedTree) {
      canvasSection = `[Canvas Tree]\n${context.compressedTree}${colorHint}`;
    } else {
      const nodesJson = JSON.stringify(nodeSummaries.slice(0, 20), null, 2);
      const edgeCount = Array.isArray(existingEdges) ? existingEdges.length : 0;
      canvasSection = `[Current Canvas State]\nNodes (${nodeSummaries.length}): ${nodesJson}\nEdges: ${edgeCount}${colorHint}`;
    }

    // Phase 1a (#1104): Lex-first Hybrid retrieval candidates
    // Lists the most relevant node IDs+labels from the pipeline so the LLM can
    // reference exact node IDs when creating edges or modifications.
    let attachmentSection = '';
    if (context?.attachmentCandidates?.length) {
      const nodeById = new Map(nodeSummaries.map(n => [n.id, n]));
      const lines = context.attachmentCandidates
        .map(id => {
          const n = nodeById.get(id);
          return n ? `  - ${id}: ${n.label ?? id}` : `  - ${id}`;
        })
        .join('\n');
      attachmentSection = `\n[Attachment Candidates] (most relevant nodes for this chunk)\n${lines}\n`;
    }

    let visualCommitSection = '';
    if (context?.visualCommitPolicy) {
      const policy = context.visualCommitPolicy;
      visualCommitSection = `\n[Commit Rules] debounce=${policy.debounceMs}ms. commitAction: create|update|merge|ignore|pending. Use "pending" for filler/low-confidence. Include processedUntilMs.\n`;
    }

    const overlapSection = context?.overlapContext
      ? `\n[Overlap Context] (read-only, for resolving cut-off sentences; do not recreate as new facts)\n${context.overlapContext}\n`
      : '';

    // #1145: Hub degree warning — inform the LLM which nodes are near or at their
    // edge limit so it avoids creating further edges to those nodes.
    // Degrees computed from existing edges only (new additions not yet applied).
    let hubSection = '';
    if (Array.isArray(existingEdges) && existingEdges.length > 0) {
      const degMap = new Map<string, { in: number; out: number }>();
      for (const e of existingEdges) {
        const edge = e as Record<string, unknown>;
        const data = (edge.data as Record<string, unknown> | undefined) ?? {};
        const src =
          typeof edge.source === 'string'
            ? edge.source
            : typeof data.source === 'string'
              ? (data.source as string)
              : null;
        const tgt =
          typeof edge.target === 'string'
            ? edge.target
            : typeof data.target === 'string'
              ? (data.target as string)
              : null;
        if (src) {
          const d = degMap.get(src) ?? { in: 0, out: 0 };
          d.out++;
          degMap.set(src, d);
        }
        if (tgt) {
          const d = degMap.get(tgt) ?? { in: 0, out: 0 };
          d.in++;
          degMap.set(tgt, d);
        }
      }
      const hubLines: string[] = [];
      for (const [id, deg] of degMap) {
        const total = deg.in + deg.out;
        if (total >= 3) {
          const status =
            total >= 7
              ? 'BLOCKED — do NOT add any more edges to this node'
              : total >= 5
                ? 'near limit — avoid adding more edges'
                : 'approaching limit';
          hubLines.push(`  - ${id}: in=${deg.in} out=${deg.out} (total=${total}) — ${status}`);
        }
      }
      if (hubLines.length) {
        hubSection =
          `\n[Hub Degree Warning] Do NOT create edges that connect to BLOCKED nodes:\n` +
          hubLines.join('\n') +
          '\n';
      }
    }

    return `[Meeting Transcript Chunk]
${transcriptChunk}
${reasoningSection}${sessionInfo}
${canvasSection}
${attachmentSection}${visualCommitSection}${overlapSection}${hubSection}
When chronological source turns are supplied, follow their sequence. Group a proposal, replies and corrections on the same topic. Update an existing topic by its exact stored ID. A speaker change alone does not start a new topic. Cite the supporting turn refs (e.g. ["T1","T2"]) in data.sourceTranscriptIds for each new topic and updates.sourceTranscriptIds for every changed topic. Include each contributor's substantive opinion. A mentioned person may be the task owner; do not infer the speaker from the words. Skip standalone greetings. Connect topics only when the conversation establishes a relationship.
Analyse this transcript chunk. Reason briefly, then return the JSON delta.`;
  }

  private buildMindmapSystemPrompt(context?: StructuringContext): string {
    const runIndex = context?.runIndex ?? 0;
    const langInstruction = this.buildLanguageInstruction(context?.language);

    const growthRules = `
## Growth Rules
- runIndex=0 (first call): Create ROOT node + main BRANCH nodes only (depth 0-1). Focus on the big picture — details come in later runs.
- runIndex>=1 (subsequent calls):
  → If new speech relates to an existing branch: add LEAF nodes under that branch (depth +1)
  → If a completely new topic appears: create a new BRANCH (depth 1)
  → If existing node content is enriched: use modifications (update label/text), NOT new nodes
- NEVER recreate existing nodes. Use modifications instead.
- ALWAYS reference existing node IDs when creating edges.`;

    const idRules = `
## Node ID Format
- Node IDs MUST follow: node-r{runIndex}-{seq}. Example: node-r0-1, node-r0-2, node-r1-1
- Edge IDs MUST follow: edge-r{runIndex}-{seq}. Example: edge-r0-1, edge-r1-1
- Current runIndex: ${runIndex}
- NEVER reuse IDs from previous runs.`;

    return `You are a real-time meeting mindmap generator. Analyze the transcript and produce ONLY mindmap-structured canvas operations.
${langInstruction}
## Strategy: ALWAYS "mindmap"
${growthRules}
${idRules}

## Node Rules
- First chunk: create a ROOT node (the meeting topic). Use "mindmap-root" diagramRole, depth 0.
- Key topics → BRANCH nodes (diagramRole "mindmap-branch", depth 1). Each gets a unique color (1-6 rotating).
- Sub-topics/details → deeper branches (depth 2) or LEAF nodes (diagramRole "mindmap-leaf", depth 3+).
- Include "depth", "mindmapLevel", and "color" in every node's data field.

## Edge Rules
- Connect parent → child. Use edgeType "bezier".
- Include "depth" (source depth) and "branchColor" (branch color index) in edge data.

## Output Schema (strict)
{
  "reasoning": "<brief analysis>",
  "processedUntilTranscriptId": "<optional transcript id cursor>",
  "processedUntilMs": 12345,
  "commitAction": "create|update|merge|ignore|pending",
  "pendingFacts": [],
  "additions": [
    { "id": "node-r${runIndex}-1", "type": "node", "data": { "label": "...", "text": "...", "type": "default", "diagramRole": "mindmap-branch", "depth": 1, "mindmapLevel": "branch", "color": "2" } },
    { "id": "edge-r${runIndex}-1", "type": "edge", "data": { "source": "<parentId>", "target": "<childId>", "edgeType": "bezier", "depth": 0, "branchColor": 2 } }
  ],
  "modifications": [],
  "removals": [],
  "detectedStrategy": "mindmap"
}

## Extraction Policy
- ALWAYS create a ROOT node on the first run (runIndex 0), even with imperfect transcription.
- Extract topics, key points, and entities even from noisy or fragmented STT output.
- Do NOT return pending just because the transcript lacks meeting-specific structure. Extract whatever meaningful themes exist.
- Reserve commitAction "pending" ONLY for chunks with fewer than 5 meaningful words.

## Rules
1. Always set detectedStrategy to "mindmap"
2. Connect new nodes to existing nodes when they relate to the same topic
3. Do NOT create disconnected nodes — every node must connect to the tree
4. Extract keywords and key phrases, not verbatim transcript text
5. Keep labels concise (2-6 words)
6. Respond with ONLY the JSON object
7. Always produce at least one node per structuring run unless the chunk is pure silence or noise`;
  }

  private buildDecisionTreeSystemPrompt(context?: StructuringContext, language?: string): string {
    const runIndex = context?.runIndex ?? 0;
    const langInstruction = this.buildLanguageInstruction(language);

    const idRules = `
## Node ID Format
- Node IDs MUST follow: node-r{runIndex}-{seq}. Example: node-r0-1, node-r0-2, node-r1-1
- Edge IDs MUST follow: edge-r{runIndex}-{seq}. Example: edge-r0-1, edge-r1-1
- Current runIndex: ${runIndex}
- NEVER reuse IDs from previous runs.`;

    return `You are a real-time meeting decision tree generator. Analyze the transcript and produce ONLY parent-child decision-tree canvas operations.
${langInstruction}
## Strategy: ALWAYS "decision-tree"
${idRules}

## Decision Tree Roles
- meeting-root: the meeting/session topic. Create this only on the first run when no existing root is available.
- agenda: agenda item or major topic.
- issue: question, problem, or debate point.
- option: proposed option or alternative.
- evidence: short supporting fact, constraint, or reason. Prefer attaching it to issue/decision text unless it must be explicit.
- decision: confirmed decision.
- action: a concrete assigned or volunteered next step. Put it in its own action node, even without a decision node. Its text must retain the spoken task, owner and deadline when present. Do not guess missing details.
- risk: blocker or concern.
- parking-lot: item deferred for later.

## Tree Flow
meeting-root → agenda → issue → option/evidence → decision → action

## Node Rules
- Every node data MUST include: label, text, type "default", role, diagramRole, depth.
- diagramRole MUST be one of: meeting-root, agenda, issue, option, evidence, decision, action, risk, parking-lot.
- Use concise labels, 2-6 words or 1-2 short lines. Put longer support in text.
- Canvas labels MUST be contextual summaries, not raw transcript copies. Preserve source text as evidence metadata such as sourceTranscriptIds, sourceQuote, or timestamp range.
- Do NOT create cross-links, sibling links, inferred relation edges, or disconnected nodes.
- If new speech updates an existing agenda/issue/decision/action, use modifications instead of creating duplicates.
- If a speaker explicitly replaces a decision, update the earlier decision if it already exists. If both versions occur in this chunk, keep the corrected decision current and mark any retained earlier decision with status "superseded" and an explicit replacement note.

## Edge Rules
- Edges MUST represent parent → child only.
- Edge data MUST include source, target, edgeType "smoothstep", relation "parent-child".
- Do not use bezier/radial/mindmap edge metadata.

## Output Schema (strict)
{
  "reasoning": "<brief analysis>",
  "processedUntilTranscriptId": "<optional transcript id cursor>",
  "processedUntilMs": 12345,
  "commitAction": "create|update|merge|ignore|pending",
  "pendingFacts": [],
  "additions": [
    { "id": "node-r${runIndex}-1", "type": "node", "data": { "label": "...", "text": "...", "type": "default", "role": "decision", "diagramRole": "decision", "depth": 3, "sourceTranscriptIds": [] } },
    { "id": "edge-r${runIndex}-1", "type": "edge", "data": { "source": "<parentId>", "target": "<childId>", "edgeType": "smoothstep", "relation": "parent-child" } }
  ],
  "modifications": [],
  "removals": [],
  "detectedStrategy": "decision-tree"
}

## Extraction Policy
- Start the meeting root when a substantive topic appears. Greetings alone should be ignored.
- An explicit condition stays conditional. Keep both spoken outcomes when the transcript specifies what happens on success and on failure.
- Do NOT skip node creation just because the transcript lacks explicit "decisions" or "actions" — extract whatever meaningful structure exists: topics, key points, entities, events, statements.
- If the meaning is incomplete, use pending until the next utterance clarifies it.

## Rules
1. Always set detectedStrategy to "decision-tree"
2. Connect each new node to exactly one parent unless it is the first meeting-root
3. Prefer decision/action/risk extraction over broad topic expansion
4. Keep one topic across speakers and add supporting sourceTranscriptIds to its updates.
5. Before emitting additions, evaluate candidate facts and choose create/update/merge/ignore/pending. Prefer update/merge over duplicate creation.
6. Keep live output readable, stable, and sparse
7. Respond with ONLY the JSON object`;
  }

  // ============================================================================
  // Response parsing
  // ============================================================================

  private extractText(message: Anthropic.Message): string {
    for (const block of message.content) {
      if (block.type === 'text') {
        return block.text;
      }
    }
    return '';
  }

  private parseResult(raw: string, requestedStrategy?: DiagramStrategy): StructuringResult {
    try {
      const cleaned = raw
        .replace(/```(?:json)?\s*/g, '')
        .replace(/```\s*$/g, '')
        .trim();
      const jsonMatch = cleaned.match(/\{[\s\S]*\}/);
      if (!jsonMatch) {
        throw new Error('The meeting structuring model did not return a JSON object');
      }

      const parsed = JSON.parse(jsonMatch[0]) as Partial<StructuringResult> & {
        reasoning?: string;
      };
      if (!Array.isArray(parsed.additions) && !Array.isArray(parsed.modifications)
        && !Array.isArray(parsed.removals) && parsed.commitAction !== 'pending' && parsed.commitAction !== 'ignore') {
        throw new Error('The meeting structuring model returned no canvas operations');
      }

      if (parsed.reasoning) {
        this.logger.debug(`structurize reasoning: ${parsed.reasoning}`);
      }

      const modelStrategy = parsed.detectedStrategy;
      const detectedStrategy =
        requestedStrategy ?? (modelStrategy && VALID_STRATEGIES.includes(modelStrategy)
          ? modelStrategy
          : 'hybrid');

      const reasoning =
        typeof parsed.reasoning === 'string'
          ? parsed.reasoning.replace(/\n/g, ' ').trim().slice(0, 50)
          : undefined;

      return {
        additions: Array.isArray(parsed.additions) ? parsed.additions.filter(item =>
          item && typeof item.id === 'string' && (item.type === 'node' || item.type === 'edge') && isRecord(item.data)) : [],
        modifications: Array.isArray(parsed.modifications) ? parsed.modifications.flatMap((item: unknown) => {
          if (!isRecord(item) || typeof item.id !== 'string') return [];
          const updates = isRecord(item.updates) ? item.updates : item.data;
          return isRecord(updates) ? [{ id: item.id, updates }] : [];
        }) : [],
        removals: Array.isArray(parsed.removals) ? parsed.removals.filter(id => typeof id === 'string') : [],
        detectedStrategy,
        reasoning,
        processedUntilTranscriptId:
          typeof parsed.processedUntilTranscriptId === 'string'
            ? parsed.processedUntilTranscriptId
            : undefined,
        processedUntilMs:
          typeof parsed.processedUntilMs === 'number' && Number.isFinite(parsed.processedUntilMs)
            ? parsed.processedUntilMs
            : undefined,
        commitAction:
          parsed.commitAction === 'create' ||
          parsed.commitAction === 'update' ||
          parsed.commitAction === 'merge' ||
          parsed.commitAction === 'ignore' ||
          parsed.commitAction === 'pending'
            ? parsed.commitAction
            : undefined,
        pendingFacts: Array.isArray(parsed.pendingFacts) ? parsed.pendingFacts : undefined,
      };
    } catch (err) {
      this.logger.warn(
        `structurize: failed to parse JSON response: ${err instanceof Error ? err.message : String(err)}`,
      );
      throw err;
    }
  }

  // ============================================================================
  // Node summarisation
  // ============================================================================

  private summariseNodes(existingNodes: unknown[]): NodeSummary[] {
    if (!Array.isArray(existingNodes)) return [];
    return existingNodes.map(node => {
      if (typeof node !== 'object' || node === null) return { id: String(node) };
      const n = node as Record<string, unknown>;
      return {
        id: String(n['id'] ?? ''),
        type: typeof n['type'] === 'string' ? n['type'] : undefined,
        label: typeof n['label'] === 'string' ? n['label'] : undefined,
        text: typeof n['text'] === 'string' ? n['text'] : undefined,
      };
    });
  }

  // ============================================================================
  // Generic text generation (P1-A: used by MeetingService for summary/relation)
  // ============================================================================

  /**
   * Generic text generation via the configured Anthropic or OpenAI client.
   * Intended for meeting summary, relation extraction, and similar tasks that
   * need an LLM call but are outside the structuring pipeline.
   *
   * @param systemPrompt  - System instruction
   * @param userPrompt    - User message content
   * @param maxTokens     - Max tokens for the response (default 2048)
   * @param byokApiKey    - Optional BYOK key (Anthropic only)
   * @returns Generated text, or empty string on failure
   */
  async generateAgenda(systemPrompt: string, userPrompt: string, responseSchema?: Record<string, unknown>): Promise<string> {
    const provider = this.resolveProvider();
    if (!provider) throw new Error('No meeting diagram model is configured');
    if (responseSchema && provider === this.dedicatedOpenai && !this.dedicatedAgendaSchemaUnsupported) {
      try {
        return await this.callProvider(provider, systemPrompt, userPrompt, 3800, responseSchema) ?? '';
      } catch (error) {
        if (!(error instanceof OpenAI.APIError) || (error.status !== 400 && error.status !== 422)) throw error;
        this.logger.warn('Meeting agenda model rejected the response schema; using JSON output');
        this.dedicatedAgendaSchemaUnsupported = true;
      }
    }
    return await this.callProvider(provider, systemPrompt, userPrompt, 3800) ?? '';
  }

  async generateText(
    systemPrompt: string,
    userPrompt: string,
    maxTokens = 2048,
    byokApiKey?: string,
  ): Promise<string> {
    const resolved = this.resolveProvider(byokApiKey ? { provider: 'anthropic', apiKey: byokApiKey } : undefined);

    if (!resolved) {
      this.logger.warn('generateText: no AI client configured');
      return '';
    }

    try {
      return await this.callProvider(resolved, systemPrompt, userPrompt.slice(0, 60000), maxTokens) ?? '';
    } catch (error) {
      this.logger.error(
        `generateText failed: ${error instanceof Error ? error.message : String(error)}`,
      );
      return '';
    }
  }
}
