/**
 * MeetingStructuringPipelineService
 *
 * Runs the AI structuring pipeline for a meeting session.
 *
 * Responsibilities:
 *   1. Claim transcript data for retry
 *   3. Resolve BYOK Anthropic key for the user
 *   4. Call StructuringService.structurize()
 *   5. Apply auto layout to new nodes
 *   6. Deduct credits (skipped when BYOK key is in use)
 *   7. Acknowledge the claim after durable persistence.
 */

import { Injectable, Logger, Optional, Inject } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { createHash } from 'node:crypto';
import { MeetingSession } from '../../entities/meeting-session.entity';
import {
  MEETING_SESSION_REPOSITORY,
  IMeetingSessionRepository,
} from './repositories';
import { type CanvasNode, type CanvasEdge } from '../../entities';
import { StructuringService } from './structuring/structuring.service';
import {
  StructuringResult,
  StructuringContext,
} from './structuring/structuring-strategy.interface';
import { StructuringContextService } from './structuring/structuring-context.service';
import { ContextRetrievalPipelineService } from './structuring/context-retrieval/context-retrieval-pipeline.service';
import { MeetingContextWorkingSetService } from './structuring/context-retrieval/working-set.service';
import { TranscriptBufferService } from './transcript-buffer.service';
import { MEETING_CREDIT_CONFIG } from './meeting-credit.config';
import { CreditService } from '../credit/credit.service';
import { UserAiKeyService } from '../ai/services/user-ai-key.service';
import { LayoutService } from '../ai/layout/layout.service';
import { RedisConfigService } from '../../common/config/redis.config';
import { NodeDedupProvenanceService } from './structuring/structuring-dedup-provenance.service';
import type { MeetingTurn } from '../../entities/canvas.entity';
import { resolveTurnReferences } from './structuring/meeting-turns';
import { estimateNodeSize } from './structuring/structuring-layout.service';
import { KEY_TTL_SECONDS, structuringRunsKey } from './structuring/redis-keys';

/**
 * Minimal node shape required by LayoutService.
 * Contains only the positional fields that layout algorithms read and write.
 * Extra fields from the StructuringResult addition `data` payload are spread in
 * at runtime via `...a.data`, so an index signature is needed to accept them.
 */
interface LayoutInputNode {
  id: string;
  x: number;
  y: number;
  width: number;
  height: number;
  [key: string]: unknown;
}

/**
 * Minimal edge shape required by LayoutService.
 * `fromNode` / `toNode` are the identifiers that layout algorithms traverse.
 */
interface LayoutInputEdge {
  id: string;
  fromNode: string;
  toNode: string;
  [key: string]: unknown;
}

/** Convenience alias for a single item in StructuringResult.additions. */
type StructuringAddition = StructuringResult['additions'][number];

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object';
}

function readExistingNodePosition(node: Record<string, unknown>): { x: number; y: number } {
  const position = node.position;
  if (isRecord(position)) {
    return { x: Number(position.x) || 0, y: Number(position.y) || 0 };
  }
  return { x: Number(node.x) || 0, y: Number(node.y) || 0 };
}

function toLayoutInputNode(node: unknown): LayoutInputNode | null {
  if (!isRecord(node) || typeof node.id !== 'string') return null;
  const { x, y } = readExistingNodePosition(node);
  return {
    ...node,
    id: node.id,
    x,
    y,
    width: Number(node.width) || 200,
    height: Number(node.height) || 80,
  };
}

function toLayoutInputEdge(edge: unknown): LayoutInputEdge | null {
  if (!isRecord(edge) || typeof edge.id !== 'string') return null;
  const fromNode = String(edge.fromNode ?? edge.source ?? '');
  const toNode = String(edge.toNode ?? edge.target ?? '');
  if (!fromNode || !toNode) return null;
  return { ...edge, id: edge.id, fromNode, toNode };
}

function isNodeSide(value: unknown): value is 'top' | 'right' | 'bottom' | 'left' {
  return value === 'top' || value === 'right' || value === 'bottom' || value === 'left';
}

// normalizeVisualText removed — echo filter disabled (false positives with Korean morphology)

function readVisualRole(data: Record<string, unknown> | undefined): string | undefined {
  const role = data?.role ?? data?.diagramRole ?? data?.type;
  return typeof role === 'string' ? role : undefined;
}

/** Phase 2-B: Redis key for reasoning history (JSON array of 1-line summaries) */
const reasoningHistoryKey = (sessionId: string): string => `meeting:reasoning:${sessionId}`;
/** Phase 2-B: Redis key for previous detected strategy */
const previousStrategyKey = (sessionId: string): string => `meeting:prev-strategy:${sessionId}`;
const visualCommitCursorKey = (sessionId: string): string => `meeting:visual-cursor:${sessionId}`;
const visualPendingFactsKey = (sessionId: string): string => `meeting:visual-pending-facts:${sessionId}`;
const visualLastCommitKey = (sessionId: string): string => `meeting:visual-last-commit:${sessionId}`;
/** TTL for context keys (2 hours) */
const CONTEXT_TTL_SECONDS = 7_200;
// Defaults — overridden by env in constructor (MEETING_VISUAL_DEBOUNCE_MS, etc.)
const DEFAULT_VISUAL_COMMIT_POLICY = {
  debounceMs: 8_000,
  overlapWindowMs: 30_000,
  overlapSegmentLimit: 5,
};
const MEANING_EVENT_ROLES = new Set([
  'meeting-root',
  'agenda',
  'issue',
  'decision',
  'action',
  'risk',
  'parking-lot',
]);
// RAW_TRANSCRIPT_ECHO_MIN_CHARS removed — echo filter disabled

export interface StructuringPipelineParams {
  loadTurns?: (ids: string[]) => Promise<MeetingTurn[]>;
  sessionId: string;
  userId: string;
  /** Meeting-owned nodes from the canvas snapshot used for this run. */
  existingNodes: unknown[];
  /** Current canvas edges — pass [] when unavailable (REST path) */
  existingEdges: unknown[];
  speakerColor?: string | undefined;
  mindmapMode?: boolean | undefined;
}

type PreparedResult = StructuringResult & { snapshotTakenAt: number; runIndex: number };
/** Indicates whether the durable result includes the supplied pending facts. */
type PersistStructuringResult = (result: PreparedResult, batchId: string, pendingId?: string, turns?: MeetingTurn[]) => Promise<boolean>;

@Injectable()
export class MeetingStructuringPipelineService {
  private readonly logger = new Logger(MeetingStructuringPipelineService.name);

  /** Feature flags — read once at init */
  private readonly v2Enabled: boolean;
  private readonly contextEnabled: boolean;
  private readonly visualCommitPolicy: typeof DEFAULT_VISUAL_COMMIT_POLICY;

  constructor(
    @Inject(MEETING_SESSION_REPOSITORY)
    private readonly sessionRepo: IMeetingSessionRepository,
    private readonly structuringService: StructuringService,
    private readonly structuringContextService: StructuringContextService,
    private readonly contextRetrievalPipeline: ContextRetrievalPipelineService,
    private readonly workingSetService: MeetingContextWorkingSetService,
    private readonly transcriptBufferService: TranscriptBufferService,
    private readonly creditService: CreditService,
    private readonly userAiKeyService: UserAiKeyService,
    private readonly layoutService: LayoutService,
    private readonly redisConfigService: RedisConfigService,
    private readonly configService: ConfigService,
    @Optional() private readonly nodeDedupService: NodeDedupProvenanceService,
  ) {
    this.v2Enabled = this.configService.get<string>('STRUCTURING_V2_ENABLED', 'true') === 'true';
    this.contextEnabled =
      this.configService.get<string>('STRUCTURING_CONTEXT_ENABLED', 'true') === 'true';
    this.visualCommitPolicy = {
      debounceMs: parseInt(this.configService.get('MEETING_VISUAL_DEBOUNCE_MS', String(DEFAULT_VISUAL_COMMIT_POLICY.debounceMs)), 10),
      overlapWindowMs: parseInt(this.configService.get('MEETING_VISUAL_OVERLAP_MS', String(DEFAULT_VISUAL_COMMIT_POLICY.overlapWindowMs)), 10),
      overlapSegmentLimit: parseInt(this.configService.get('MEETING_VISUAL_OVERLAP_SEGMENTS', String(DEFAULT_VISUAL_COMMIT_POLICY.overlapSegmentLimit)), 10),
    };
    this.logger.log(`Structuring v2: enabled=${this.v2Enabled}, context=${this.contextEnabled}, debounce=${this.visualCommitPolicy.debounceMs}ms`);
  }

  /** Returns the number of successful structuring runs for the session (from Redis counter). */
  async getStructuringRunsCount(sessionId: string): Promise<number> {
    const redis = this.redisConfigService.getClient();
    const raw = await redis.get(structuringRunsKey(sessionId));
    return raw ? parseInt(raw, 10) : 0;
  }

  /**
   * Flush pending facts as a forced commit when a meeting session ends.
   * This prevents pending structuring results from being lost when clearSession deletes Redis keys.
   * Called by the controller BEFORE clearSession.
   */
  async flushPendingOnEnd(params: StructuringPipelineParams, persist: PersistStructuringResult): Promise<boolean> {
    const { sessionId, userId, existingNodes, existingEdges, speakerColor, mindmapMode } = params;
    const redis = this.redisConfigService.getClient();

    // 1. Check if there are pending facts in Redis
    const pendingRaw = await redis.get(visualPendingFactsKey(sessionId));

    // 2. Also flush any remaining buffer content
    const batch = await this.transcriptBufferService.flushBuffer(sessionId);

    if (!pendingRaw && !batch) {
      this.logger.debug(`[${sessionId}] flushPendingOnEnd: no pending facts or buffer — skipping`);
      return false;
    }

    this.logger.log(
      `[${sessionId}] flushPendingOnEnd: flushing pending facts + remaining buffer on session end`,
    );

    // 3. Build a combined chunk from buffer + pending fact texts
    const pendingTexts: string[] = [];
    if (pendingRaw) {
      try {
        const pendingFacts = JSON.parse(pendingRaw) as Array<{ text?: string }>;
        for (const f of pendingFacts) {
          if (f.text) pendingTexts.push(f.text);
        }
      } catch {
        // non-fatal
      }
    }

    const pendingText = pendingTexts.join('\n').trim();
    const combinedChunk = [batch?.text, pendingText].filter(Boolean).join('\n').trim();
    if (!combinedChunk || (!batch?.transcriptIds?.length && combinedChunk.split(/\s+/).filter(Boolean).length < 3)) {
      this.logger.debug(`[${sessionId}] flushPendingOnEnd: combined chunk too small — skipping`);
      if (pendingRaw) await redis.del(visualPendingFactsKey(sessionId));
      if (batch) await this.transcriptBufferService.completeFlushedBuffer(sessionId, batch);
      return Boolean(batch);
    }

    // 4. Run structuring with forceCommit context
    const snapshotTakenAt = Date.now();
    const runIndex = await this.getStructuringRunsCount(sessionId);

    const sessionLanguage = await this.getSessionLanguage(sessionId);

    const context = this.v2Enabled
      ? await this.buildContext(sessionId, runIndex, existingNodes, existingEdges, combinedChunk, sessionLanguage)
      : undefined;

    // Override visual commit policy to force immediate commit
    if (context) {
      context.visualCommitPolicy = { debounceMs: 0, overlapWindowMs: 0, overlapSegmentLimit: 0 };
    }

    let byok: { apiKey: string; provider: 'anthropic' | 'openai' } | undefined;
    try {
      const anthropicKey = await this.userAiKeyService.getDecryptedKey(userId, 'anthropic');
      if (anthropicKey) {
        byok = { apiKey: anthropicKey, provider: 'anthropic' };
      } else {
        const openaiKey = await this.userAiKeyService.getDecryptedKey(userId, 'openai');
        if (openaiKey) {
          byok = { apiKey: openaiKey, provider: 'openai' };
        }
      }
    } catch {
      // non-fatal
    }

    const turns = await params.loadTurns?.(batch?.transcriptIds ?? []) ?? [];
    let result = await this.structuringService.structurize(
      combinedChunk,
      existingNodes,
      existingEdges,
      speakerColor,
      byok,
      mindmapMode,
      context,
      sessionLanguage,
      ...(turns.length ? [turns] : []),
    );

    // Force commit — override any pending/ignore to create
    if (result.commitAction === 'pending' || result.commitAction === 'ignore') {
      this.logger.log(`[${sessionId}] flushPendingOnEnd: force-overriding commitAction=${result.commitAction} → create`);
      result = { ...result, commitAction: 'create' };
    }

    const hasContent =
      (result.additions?.length ?? 0) > 0 ||
      (result.modifications?.length ?? 0) > 0 ||
      (result.removals?.length ?? 0) > 0;

    let pendingProcessed = true;
    if (!hasContent) {
      this.logger.debug(`[${sessionId}] flushPendingOnEnd: AI returned empty result even with force commit`);
    } else {
      const pendingId = pendingText ? `pending-${createHash('sha256').update(pendingText).digest('hex')}` : undefined;
      const batchId = batch?.id ?? pendingId!;
      resolveTurnReferences(result, turns, mindmapMode ? (sessionLanguage === 'ko' ? '관련 발언' : 'Discussion') : undefined, existingNodes);
      pendingProcessed = await persist({ ...result, snapshotTakenAt, runIndex }, batchId, batch ? pendingId : undefined, turns);
    }
    if (pendingRaw && pendingProcessed) await redis.del(visualPendingFactsKey(sessionId));
    if (batch) await this.transcriptBufferService.completeFlushedBuffer(sessionId, batch);
    return Boolean(batch);
  }

  private async getSessionLanguage(sessionId: string): Promise<string | undefined> {
    try {
      const session = await this.sessionRepo.findOne({
        where: { id: sessionId },
        select: { language: true },
      });
      return session?.language?.trim() || undefined;
    } catch {
      return undefined;
    }
  }

  /**
   * Phase 2-B + 3-A: Build StructuringContext from Redis state.
   * Phase 1a (#1104): Also runs ContextRetrievalPipeline to populate attachmentCandidates.
   */
  private async buildContext(
    sessionId: string,
    runIndex: number,
    existingNodes: unknown[],
    existingEdges: unknown[],
    transcriptChunk: string,
    language?: string,
  ): Promise<StructuringContext> {
    let reasoningHistory: string[] = [];
    let previousStrategy: StructuringContext['previousStrategy'] = null;

    // Only load reasoning state when STRUCTURING_CONTEXT_ENABLED=true
    if (this.contextEnabled) {
      const redis = this.redisConfigService.getClient();

      const reasoningRaw = await redis.get(reasoningHistoryKey(sessionId));
      if (reasoningRaw) {
        try {
          reasoningHistory = JSON.parse(reasoningRaw);
        } catch {
          /* ignore */
        }
      }

      const strategyRaw = await redis.get(previousStrategyKey(sessionId));
      if (
        strategyRaw === 'mindmap' ||
        strategyRaw === 'flowchart' ||
        strategyRaw === 'hybrid' ||
        strategyRaw === 'decision-tree'
      ) {
        previousStrategy = strategyRaw;
      }
    }

    // Phase 2-A: Build compressed tree representation of current canvas
    const compressedTree = this.structuringContextService.buildCompressedTree(
      existingNodes,
      existingEdges,
    );

    // Phase 1a (#1104): Run Lex-first Hybrid pipeline to retrieve relevant node IDs
    let attachmentCandidates: string[] | undefined;
    try {
      const nodes = (
        existingNodes as Array<{ id?: string; label?: string; text?: string; data?: { label?: string; text?: string } }>
      )
        .filter(n => n?.id)
        .map(n => ({
          id: n.id!,
          data: {
            label: n.data?.label ?? n.label ?? n.id!,
            text: n.data?.text ?? n.text ?? '',
          },
        }));
      const edges = (existingEdges as Array<{ id?: string; source?: string; target?: string }>)
        .filter(e => e?.source && e?.target)
        .map(e => ({
          id: e.id ?? `${e.source}-${e.target}`,
          source: e.source!,
          target: e.target!,
        }));

      const candidates = await this.contextRetrievalPipeline.retrieve(
        sessionId,
        transcriptChunk,
        { nodes, edges },
        { recentActivity: [], reasoningHistory, runIndex, previousStrategy },
      );
      if (candidates.length) attachmentCandidates = candidates;
    } catch (err) {
      this.logger.warn(
        `[${sessionId}] ContextRetrievalPipeline failed — proceeding without candidates: ${err instanceof Error ? err.message : String(err)}`,
      );
    }

    const visualCommitPolicy = this.visualCommitPolicy;
    const overlapContext = await this.transcriptBufferService.getOverlapContext?.(
      sessionId,
      transcriptChunk,
      {
        windowMs: visualCommitPolicy.overlapWindowMs,
        segmentLimit: visualCommitPolicy.overlapSegmentLimit,
      },
    );

    return {
      sessionId,
      runIndex,
      compressedTree,
      reasoningHistory,
      previousStrategy,
      totalNodeCount: Array.isArray(existingNodes) ? existingNodes.length : 0,
      totalEdgeCount: Array.isArray(existingEdges) ? existingEdges.length : 0,
      language,
      attachmentCandidates,
      ...(overlapContext ? { overlapContext } : {}),
      visualCommitPolicy,
    };
  }

  private async saveVisualCommitState(
    sessionId: string,
    result: StructuringResult,
  ): Promise<void> {
    const redis = this.redisConfigService.getClient();
    const cursor: Record<string, unknown> = {};
    if (result.processedUntilTranscriptId) {
      cursor.processedUntilTranscriptId = result.processedUntilTranscriptId;
    }
    if (typeof result.processedUntilMs === 'number') {
      cursor.processedUntilMs = result.processedUntilMs;
    }
    if (result.commitAction) {
      cursor.commitAction = result.commitAction;
    }

    if (Object.keys(cursor).length > 0) {
      await redis.set(
        visualCommitCursorKey(sessionId),
        JSON.stringify(cursor),
        'EX',
        CONTEXT_TTL_SECONDS,
      );
    }

    if (Array.isArray(result.pendingFacts)) {
      await redis.set(
        visualPendingFactsKey(sessionId),
        JSON.stringify(result.pendingFacts),
        'EX',
        CONTEXT_TTL_SECONDS,
      );
    }
  }

  private hasMeaningEvent(result: StructuringResult): boolean {
    for (const addition of result.additions ?? []) {
      if (addition.type !== 'node') continue;
      const role = readVisualRole(addition.data);
      if (role && MEANING_EVENT_ROLES.has(role)) return true;
    }

    for (const modification of result.modifications ?? []) {
      const updates = modification.updates;
      if (Array.isArray(updates.sourceTranscriptIds) && updates.sourceTranscriptIds.length) return true;
      const nestedData = isRecord(updates.data) ? updates.data : undefined;
      const role = readVisualRole({
        ...updates,
        ...(nestedData ?? {}),
      });
      if (role && MEANING_EVENT_ROLES.has(role)) return true;

      const status = updates.status ?? nestedData?.status;
      if (typeof status === 'string' && status.trim()) return true;
    }

    return false;
  }

  // isRawTranscriptEcho removed — disabled due to Korean morphology false positives.
  // Node dedup (structuring-dedup-provenance) catches genuine duplicates.

  private toPendingVisualCommit(
    result: StructuringResult,
    reason: 'debounceWindow',
    transcriptChunk: string,
  ): StructuringResult {
    return {
      ...result,
      commitAction: 'pending',
      additions: [],
      modifications: [],
      removals: [],
      pendingFacts: [
        ...(Array.isArray(result.pendingFacts) ? result.pendingFacts : []),
        {
          reason,
          text: transcriptChunk.slice(0, 300),
          confidence: 0.3,
        },
      ],
    };
  }

  private async applyVisualCommitGate(
    sessionId: string,
    result: StructuringResult,
    transcriptChunk: string,
    redis: Pick<ReturnType<RedisConfigService['getClient']>, 'get'>,
    visualCommitPolicy = this.visualCommitPolicy,
  ): Promise<StructuringResult> {
    if (result.commitAction === 'pending' || result.commitAction === 'ignore') {
      return result;
    }

    // Echo filter removed — false positives with Korean morphology; dedup handles real duplicates.

    if (this.hasMeaningEvent(result)) {
      return result;
    }

    const lastCommitRaw = await redis.get(visualLastCommitKey(sessionId));
    const lastCommitAt = Number(lastCommitRaw);
    const elapsedMs = Number.isFinite(lastCommitAt) ? Date.now() - lastCommitAt : Infinity;
    if (elapsedMs < visualCommitPolicy.debounceMs) {
      this.logger.debug(
        `[${sessionId}] Visual commit gated: debounce window (${elapsedMs}ms)`,
      );
      return this.toPendingVisualCommit(result, 'debounceWindow', transcriptChunk);
    }

    return result;
  }

  private async saveLastVisualCommitAt(sessionId: string): Promise<void> {
    const redis = this.redisConfigService.getClient();
    await redis.set(
      visualLastCommitKey(sessionId),
      String(Date.now()),
      'EX',
      CONTEXT_TTL_SECONDS,
    );
  }

  /**
   * Phase 2-B: Save reasoning summary to Redis (sliding window of 5).
   */
  private async saveReasoningHistory(
    sessionId: string,
    reasoning: string | undefined,
    detectedStrategy: string,
  ): Promise<void> {
    const redis = this.redisConfigService.getClient();

    // Save detected strategy
    await redis.set(previousStrategyKey(sessionId), detectedStrategy, 'EX', CONTEXT_TTL_SECONDS);

    // Append reasoning to history (max 5 entries)
    if (reasoning) {
      let history: string[] = [];
      const raw = await redis.get(reasoningHistoryKey(sessionId));
      if (raw) {
        try {
          history = JSON.parse(raw);
        } catch {
          /* ignore */
        }
      }
      history.push(reasoning);
      if (history.length > 5) history = history.slice(-5);
      await redis.set(
        reasoningHistoryKey(sessionId),
        JSON.stringify(history),
        'EX',
        CONTEXT_TTL_SECONDS,
      );
    }
  }

  /**
   * Run the full structuring pipeline for the given session.
   *
   * Returns the StructuringResult when structuring was performed,
   * or a skip reason when the buffer does not produce a graph change.
   */
  /** #1099: Skip reason for status events */
  static readonly SKIP_EMPTY_BUFFER = 'emptyBuffer' as const;
  static readonly SKIP_EMPTY_RESULT = 'emptyResult' as const;
  static readonly SKIP_PENDING_VISUAL_COMMIT = 'pendingVisualCommit' as const;
  static readonly SKIP_IGNORED_VISUAL_COMMIT = 'ignoredVisualCommit' as const;

  async run(
    params: StructuringPipelineParams,
    persist: PersistStructuringResult,
  ): Promise<
    | PreparedResult
    | { skipped: 'emptyBuffer' | 'emptyResult' | 'smallChunk' | 'pendingVisualCommit' | 'ignoredVisualCommit' }
  > {
    const { sessionId, userId, existingNodes, existingEdges, speakerColor, mindmapMode } = params;
    // #1096: Capture snapshot timestamp for stale LLM response detection
    const snapshotTakenAt = Date.now();

    const redis = this.redisConfigService.getClient();
    await this.transcriptBufferService.markTriggered(sessionId);

    const batch = await this.transcriptBufferService.flushBuffer(sessionId);
    if (!batch) {
      this.logger.debug(`[${sessionId}] Buffer empty after flush — skipping structuring`);
      return { skipped: 'emptyBuffer' };
    }

    const { text: chunk } = batch;

    const wordCount = chunk.split(/\s+/).filter(Boolean).length;
    if (wordCount < 3) {
      this.logger.debug(`[${sessionId}] Chunk too small (${wordCount} words) — re-buffering`);
      await this.transcriptBufferService.completeFlushedBuffer(sessionId, batch, true);
      return { skipped: 'smallChunk' };
    }

    this.logger.log(`[${sessionId}] Structuring pipeline triggered (${wordCount} words)`);

    const sessionLanguage = await this.getSessionLanguage(sessionId);

    // Phase 2-B + 3-A: Build structuring context (gated by STRUCTURING_V2_ENABLED)
    const runIndex = await this.getStructuringRunsCount(sessionId);
    const context = this.v2Enabled
      ? await this.buildContext(
          sessionId,
          runIndex,
          existingNodes,
          existingEdges,
          chunk,
          sessionLanguage,
        )
      : undefined;

    // Resolve BYOK key — anthropic first, then openai — failure is non-fatal
    let byok: { apiKey: string; provider: 'anthropic' | 'openai' } | undefined;
    try {
      const anthropicKey = await this.userAiKeyService.getDecryptedKey(userId, 'anthropic');
      if (anthropicKey) {
        byok = { apiKey: anthropicKey, provider: 'anthropic' };
        this.logger.debug(`[${sessionId}] Using BYOK Anthropic key for structuring`);
      } else {
        const openaiKey = await this.userAiKeyService.getDecryptedKey(userId, 'openai');
        if (openaiKey) {
          byok = { apiKey: openaiKey, provider: 'openai' };
          this.logger.debug(`[${sessionId}] Using BYOK OpenAI key for structuring`);
        }
      }
    } catch {
      // non-fatal
    }

    const turns = await params.loadTurns?.(batch.transcriptIds ?? []) ?? [];
    let result = await this.structuringService.structurize(
      chunk,
      existingNodes,
      existingEdges,
      speakerColor,
      byok,
      mindmapMode,
      context,
      sessionLanguage,
      ...(turns.length ? [turns] : []),
    );

    result = await this.applyVisualCommitGate(
      sessionId,
      result,
      chunk,
      redis,
      context?.visualCommitPolicy ?? this.visualCommitPolicy,
    );

    if (result.commitAction === 'pending' || result.commitAction === 'ignore') {
      const pendingFacts = result.pendingFacts?.length ? result.pendingFacts : [{ text: chunk }];
      if (result.commitAction === 'pending' && turns.length) {
        // Requeue the original entries so the next run sees their names, order and evidence.
        await this.transcriptBufferService.completeFlushedBuffer(sessionId, batch, true);
        return { skipped: 'pendingVisualCommit' };
      }
      await this.saveVisualCommitState(sessionId, result.commitAction === 'pending' ? { ...result, pendingFacts } : result);
      await this.transcriptBufferService.completeFlushedBuffer(sessionId, batch);
      this.logger.debug(
        `[${sessionId}] Visual commit gated: commitAction=${result.commitAction}`,
      );
      return {
        skipped: result.commitAction === 'pending'
          ? MeetingStructuringPipelineService.SKIP_PENDING_VISUAL_COMMIT
          : MeetingStructuringPipelineService.SKIP_IGNORED_VISUAL_COMMIT,
      };
    }

    resolveTurnReferences(result, turns, mindmapMode ? (sessionLanguage === 'ko' ? '관련 발언' : 'Discussion') : undefined, existingNodes);
    // #1144: Node dedup-with-provenance — convert near-duplicate additions to
    // modifications before layout is applied.
    if (this.nodeDedupService && (!turns.length || mindmapMode)) {
      try {
        result = await this.nodeDedupService.apply(result, existingNodes, chunk, runIndex);
      } catch (dedupErr) {
        this.logger.warn(
          `[${sessionId}] NodeDedupProvenance failed — proceeding without dedup: ` +
            `${dedupErr instanceof Error ? dedupErr.message : String(dedupErr)}`,
        );
      }
    }

    // Skip empty structuring results
    const hasContent =
      (result.additions?.length ?? 0) > 0 ||
      (result.modifications?.length ?? 0) > 0 ||
      (result.removals?.length ?? 0) > 0;

    if (!hasContent) {
      this.logger.debug(`[${sessionId}] Structuring returned empty result — skipping`);
      await this.saveVisualCommitState(sessionId, result);
      await this.transcriptBufferService.completeFlushedBuffer(sessionId, batch);
      return { skipped: 'emptyResult' };
    }

    this.logger.log(
      `[${sessionId}] Structuring result: +${result.additions?.length ?? 0} nodes/edges, ` +
        `~${result.modifications?.length ?? 0} mods, -${result.removals?.length ?? 0} removals, ` +
        `strategy=${result.detectedStrategy}`,
    );

    // Apply auto layout to new node additions
    if (result.additions?.length) {
      try {
        const nodeAdditions = result.additions.filter(a => a.type === 'node');
        const edgeAdditions = result.additions.filter(a => a.type === 'edge');

        if (nodeAdditions.length > 0) {
          // Build lightweight node/edge descriptors for the layout engine.
          // LayoutService only reads { id, x, y, width, height } from nodes
          // and { id, fromNode, toNode } from edges — the remaining fields are
          // passed through from addition.data and are unused by the algorithms.
          const newLayoutNodes: LayoutInputNode[] = nodeAdditions.map(a => {
            const label = (a.data.label ?? a.data.text ?? a.data.name ?? '') as string;
            const { width, height } = estimateNodeSize(label);
            return {
              id: a.id,
              x: 0,
              y: 0,
              width,
              height,
              ...a.data, // caller-supplied w/h overrides estimation if present
            };
          });
          const newLayoutNodeIds = new Set(newLayoutNodes.map(n => n.id));
          const existingLayoutNodes = (existingNodes ?? [])
            .map(toLayoutInputNode)
            .filter((n): n is LayoutInputNode => n !== null)
            .filter(n => !newLayoutNodeIds.has(n.id));
          const layoutNodes: LayoutInputNode[] =
            mindmapMode || result.detectedStrategy === 'decision-tree'
              ? [...existingLayoutNodes, ...newLayoutNodes]
              : newLayoutNodes;
          const existingLayoutEdges = (existingEdges ?? [])
            .map(toLayoutInputEdge)
            .filter((e): e is LayoutInputEdge => Boolean(e));
          const newLayoutEdges: LayoutInputEdge[] = edgeAdditions.map(a => ({
            id: a.id,
            fromNode: (a.data.source as string) || '',
            toNode: (a.data.target as string) || '',
            ...a.data,
          }));
          const layoutEdges: LayoutInputEdge[] =
            mindmapMode || result.detectedStrategy === 'decision-tree'
              ? [...existingLayoutEdges, ...newLayoutEdges]
              : newLayoutEdges;

          // LayoutService expects CanvasNode[]/CanvasEdge[], but only uses the
          // positional subset defined by LayoutInputNode/LayoutInputEdge above.
          // The cast is intentional: layout algorithms are position-only and do
          // not access CanvasNode-specific fields such as `type`.
          const layoutAlgorithm: 'tree' | 'auto' =
            mindmapMode || result.detectedStrategy === 'decision-tree' ? 'tree' : 'auto';
          const layoutResult = this.layoutService.applyLayout(
            layoutNodes as LayoutInputNode[] as unknown as CanvasNode[],
            layoutEdges as LayoutInputEdge[] as unknown as CanvasEdge[],
            layoutAlgorithm,
          );
          const existingById = new Map(existingLayoutNodes.map(n => [n.id, n]));
          const layoutById = new Map(
            layoutResult.nodes.map(n => [n.id, n as unknown as LayoutInputNode]),
          );
          const anchorId =
            newLayoutEdges.find(e => existingById.has(e.fromNode) && newLayoutNodeIds.has(e.toNode))?.fromNode ??
            newLayoutEdges.find(e => existingById.has(e.toNode) && newLayoutNodeIds.has(e.fromNode))?.toNode ??
            existingLayoutNodes[0]?.id;
          const anchorActual = anchorId ? existingById.get(anchorId) : undefined;
          const anchorLaidOut = anchorId ? layoutById.get(anchorId) : undefined;
          const anchorOffset = anchorActual && anchorLaidOut
            ? { x: anchorActual.x - anchorLaidOut.x, y: anchorActual.y - anchorLaidOut.y }
            : { x: 0, y: 0 };

          for (const layoutNode of layoutResult.nodes) {
            const addition: StructuringAddition | undefined = nodeAdditions.find(
              a => a.id === layoutNode.id,
            );
            if (addition) {
              addition.data = {
                ...addition.data,
                position: { x: layoutNode.x + anchorOffset.x, y: layoutNode.y + anchorOffset.y },
                width: layoutNode.width,
                height: layoutNode.height,
              };
            }
          }

          const layoutEdgesById = new Map(
            layoutResult.edges.map(e => [e.id, e as unknown as LayoutInputEdge]),
          );
          const isDecisionTree = mindmapMode || result.detectedStrategy === 'decision-tree';
          for (const edgeAddition of edgeAdditions) {
            const layoutEdge = layoutEdgesById.get(edgeAddition.id);
            const explicitFromSide = isNodeSide(edgeAddition.data.fromSide)
              ? edgeAddition.data.fromSide
              : undefined;
            const explicitToSide = isNodeSide(edgeAddition.data.toSide)
              ? edgeAddition.data.toSide
              : undefined;
            edgeAddition.data = {
              ...edgeAddition.data,
              source: String(edgeAddition.data.source ?? edgeAddition.data.fromNode ?? ''),
              target: String(edgeAddition.data.target ?? edgeAddition.data.toNode ?? ''),
              edgeType: isDecisionTree ? 'smoothstep' : (edgeAddition.data.edgeType ?? layoutEdge?.edgeType),
              relation: edgeAddition.data.relation ?? (isDecisionTree ? 'parent-child' : undefined),
              ...(isDecisionTree
                ? {
                    ...(explicitFromSide ? { fromSide: explicitFromSide } : {}),
                    ...(explicitToSide ? { toSide: explicitToSide } : {}),
                  }
                : {
                    fromSide: layoutEdge?.fromSide ?? edgeAddition.data.fromSide,
                    toSide: layoutEdge?.toSide ?? edgeAddition.data.toSide,
                  }),
              toEnd: edgeAddition.data.toEnd ?? 'arrow',
            };
          }

          this.logger.debug(
            `[${sessionId}] Layout applied: ${layoutResult.metadata.algorithm}, ` +
              `${layoutResult.metadata.computeTimeMs}ms`,
          );
        }
      } catch (layoutErr) {
        this.logger.warn(
          `[${sessionId}] Layout failed — broadcasting without layout: ${layoutErr}`,
        );
      }
    }

    // Phase 3-B: Deduplicate node IDs (v2 only)
    if (this.v2Enabled && result.additions?.length) {
      const existingNodeIds = new Set(
        (existingNodes as Array<{ id?: string }>).map(n => n?.id).filter(Boolean) as string[],
      );
      for (const item of result.additions) {
        if (existingNodeIds.has(item.id)) {
          const oldId = item.id;
          item.id = `node-r${runIndex}-dup-${Date.now().toString(36)}`;
          this.logger.warn(
            `[${sessionId}] Duplicate node ID "${oldId}" → renamed to "${item.id}"`,
          );
        }
        // Track newly added IDs to catch intra-batch duplicates
        existingNodeIds.add(item.id);
      }
    }

    const prepared = { ...result, snapshotTakenAt, runIndex };
    await persist(prepared, batch.id, undefined, turns);
    await this.saveVisualCommitState(sessionId, result);
    await this.transcriptBufferService.completeFlushedBuffer(sessionId, batch);

    // Best-effort credit deduction (skipped when BYOK key is in use)
    if (!byok) {
      try {
        await this.creditService.deductCredits(
          userId,
          MEETING_CREDIT_CONFIG.structuringPerCall,
          'Meeting AI structuring',
          { sessionId, source: 'meeting_structuring' },
        );
      } catch (creditErr) {
        this.logger.warn(
          `[${sessionId}] Credit deduction for structuring failed: ` +
            `${creditErr instanceof Error ? creditErr.message : String(creditErr)}`,
        );
      }
    }

    // Phase 2-B: Save reasoning (gated by both flags)
    if (this.v2Enabled && this.contextEnabled) {
      await this.saveReasoningHistory(sessionId, result.reasoning, result.detectedStrategy);
    }

    // Phase 1a (#1104): Update working set with newly added node IDs
    if (this.v2Enabled && result.additions?.length) {
      const addedNodeIds = result.additions.filter(a => a.type === 'node').map(a => a.id);
      if (addedNodeIds.length) {
        this.workingSetService.addActivity(sessionId, addedNodeIds).catch(err => {
          this.logger.warn(
            `[${sessionId}] Working set update failed: ${err instanceof Error ? err.message : String(err)}`,
          );
        });
      }
    }

    // Increment per-session structuring run counter (for test pipeline-status endpoint)
    const runsKey = structuringRunsKey(sessionId);
    await redis.incr(runsKey);
    await redis.expire(runsKey, KEY_TTL_SECONDS);
    await this.saveLastVisualCommitAt(sessionId);

    // #1096: Attach snapshot timestamp for FE stale detection
    // #1099: Include runIndex for status events
    return prepared;
  }
}
