import {
  Injectable,
  Logger,
  NotFoundException,
  BadRequestException,
  ForbiddenException,
  InternalServerErrorException,
  ConflictException,
  Optional,
} from '@nestjs/common';
import { Inject } from '@nestjs/common';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { DataSource, In, IsNull } from 'typeorm';
import { withAdvisoryLock } from '../../common/db/advisory-lock';
import { MeetingSession, MeetingStatus } from '../../entities/meeting-session.entity';
import { Canvas, CanvasNode, CanvasEdge, type MeetingTurn } from '../../entities/canvas.entity';
import { MeetingTranscript } from '../../entities/meeting-transcript.entity';
import { CanvasPermissionRole } from '../../entities/canvas-permission.entity';
import { MEETING_CREDIT_CONFIG } from './meeting-credit.config';
import { BetaService } from '../beta/beta.service';
import { CreditService } from '../credit/credit.service';
import { StorageService } from '../../common/storage/storage.service';
import { AnthropicStructuringProvider } from './structuring/anthropic-structuring.provider';
import { PermissionService } from '../permission/permission.service';
import {
  MEETING_SESSION_REPOSITORY,
  MEETING_TRANSCRIPT_REPOSITORY,
  MEETING_CANVAS_REPOSITORY,
  IMeetingSessionRepository,
  IMeetingTranscriptRepository,
  IMeetingCanvasRepository,
} from './repositories';
import { meetingCloseKey } from './repositories/meeting-audio-job.repository';

/**
 * DTO for adding a transcript segment
 */
export interface AddTranscriptDto {
  speakerId?: string | null;
  speakerName?: string | null;
  speakerColor?: string | null;
  text: string;
  startMs: number;
  endMs: number;
  confidence?: number;
  isStructured?: boolean;
}

/**
 * Meeting start options
 */
export interface StartSessionOptions {
  transcriptEnabled?: boolean;
  summaryEnabled?: boolean;
  mindmapMode?: boolean;
  agendaMode?: boolean;
}

export const MEETING_TRANSCRIPT_PERSISTED = 'meeting.transcript.persisted';

interface CommitRecordingUploadDto {
  objectKey?: string;
  mimeType?: string;
  sizeBytes?: number;
}

interface RecordingUploadUrlResponse {
  uploadUrl: string;
  objectKey: string;
  expiresIn: number;
  contentType: string;
}

/**
 * MeetingService
 *
 * Handles business logic for:
 * - Session lifecycle (start / pause / resume / end)
 * - Transcript storage
 * - Credit accounting (basic deduction on session start)
 * - AI-powered session summary on end (when summaryEnabled)
 */
@Injectable()
export class MeetingService {
  private readonly logger = new Logger(MeetingService.name);

  constructor(
    @Inject(MEETING_SESSION_REPOSITORY)
    private readonly sessionRepo: IMeetingSessionRepository,
    @Inject(MEETING_TRANSCRIPT_REPOSITORY)
    private readonly transcriptRepo: IMeetingTranscriptRepository,
    @Inject(MEETING_CANVAS_REPOSITORY)
    private readonly canvasRepo: IMeetingCanvasRepository,
    private readonly dataSource: DataSource,
    private readonly creditService: CreditService,
    private readonly storageService: StorageService,
    private readonly structuringProvider: AnthropicStructuringProvider,
    private readonly permissions: PermissionService,
    @Optional() private readonly events?: EventEmitter2,
    @Optional() private readonly beta?: BetaService,
  ) {}

  // ============================================================================
  // Session lifecycle
  // ============================================================================

  /**
   * Create and immediately start a new meeting session.
   * - Cleans up stale (4h+) ACTIVE/PAUSED sessions for the canvas first.
   * - Rejects if another ACTIVE or PAUSED session already exists.
   * - Deducts sessionStart credits from the host's account.
   */
  async startSession(
    userId: string,
    canvasId: string,
    title: string,
    language = 'ko',
    options: StartSessionOptions = {},
  ): Promise<MeetingSession> {
    await this.requireCanvasAccess(canvasId, userId, CanvasPermissionRole.EDITOR);
    this.logger.log(`Starting meeting session: canvas=${canvasId} host=${userId}`);
    const sessionStartCredits = this.beta?.enabled ? 0 : MEETING_CREDIT_CONFIG.sessionStart;

    // 1. 비정상 종료 세션 정리 (4시간 이상 경과한 ACTIVE/PAUSED 세션)
    await this.cleanupStaleSessions(canvasId);

    // 2. 중복 시작 방지 + 세션 생성을 트랜잭션으로 감싸 race condition 방지
    const saved = await this.dataSource.transaction(async manager => {
      return withAdvisoryLock(manager, `meeting:start:${canvasId}`, async () => {
        const existing = await manager
          .getRepository(MeetingSession)
          .createQueryBuilder('session')
          .where('session.canvasId = :canvasId AND session.status IN (:...statuses)', {
            canvasId,
            statuses: [MeetingStatus.ACTIVE, MeetingStatus.PAUSED],
          })
          .getOne();

        if (existing) {
          throw new BadRequestException(
            `Canvas already has an ongoing meeting session (${existing.id}). End or wait for it to complete first.`,
          );
        }

        await this.beta?.assertCanStartMeeting(manager, userId, options.transcriptEnabled !== false);

        const session = manager.getRepository(MeetingSession).create({
          canvasId,
          hostUserId: userId,
          title,
          language,
          status: MeetingStatus.ACTIVE,
          options: {
            transcriptEnabled: options.transcriptEnabled ?? true,
            summaryEnabled: options.summaryEnabled ?? true,
            mindmapMode: options.mindmapMode ?? false,
            ...(options.agendaMode === true ? { agendaMode: true } : {}),
          },
          startedAt: new Date(),
          creditsUsed: sessionStartCredits,
        });

        return manager.save(session);
      });
    });

    if (!sessionStartCredits) return saved;

    // 4. 세션 시작 크레딧 차감
    // #1012: await로 전환 — 차감 성공/실패를 동기적으로 처리하여 creditsUsed 정합성 보장.
    // 차감 실패 시 session을 종료하지 않고 creditsUsed만 0으로 리셋 (미팅 시작 영향 없음).
    try {
      await this.creditService.deductCredits(
        userId,
        sessionStartCredits,
        'Meeting session start',
        {
          canvasId,
          sessionId: saved.id,
          source: 'meeting_session_start',
        },
      );
      this.logger.debug(
        `[${saved.id}] Session start credit deduction succeeded: userId=${userId} credits=${sessionStartCredits}`,
      );
    } catch (err) {
      // Non-fatal: log and reset creditsUsed so the session record is not misleading
      this.logger.error(
        `[${saved.id}] Session start credit deduction failed — userId=${userId} credits=${MEETING_CREDIT_CONFIG.sessionStart} canvasId=${canvasId}: ${err instanceof Error ? err.message : String(err)}`,
      );
      try {
        await this.sessionRepo.update(saved.id, { creditsUsed: 0 });
        saved.creditsUsed = 0;
      } catch (updateErr) {
        this.logger.error(
          `[${saved.id}] Failed to reset creditsUsed after deduction failure: ${updateErr instanceof Error ? updateErr.message : String(updateErr)}`,
        );
      }
    }

    return saved;
  }

  /**
   * 비정상 종료된 stale 세션을 정리합니다.
   * 4시간 이상 경과한 ACTIVE/PAUSED 세션을 ENDED로 표시합니다.
   */
  private async cleanupStaleSessions(canvasId: string): Promise<void> {
    const staleThreshold = new Date(Date.now() - 4 * 60 * 60 * 1000); // 4시간 전

    const affected = await this.sessionRepo.cleanupStaleSessions(canvasId, staleThreshold);

    if (affected > 0) {
      this.logger.warn(
        `[cleanupStaleSessions] Closed ${affected} stale session(s) for canvas ${canvasId}`,
      );
    }
  }

  /**
   * Pause an active meeting session.
   * Only the host may pause.
   */
  async pauseSession(sessionId: string, userId: string): Promise<MeetingSession> {
    await this.dataSource.transaction(async manager => {
      return withAdvisoryLock(manager, `meeting:pause:${sessionId}`, async () => {
        const repo = manager.getRepository(MeetingSession);

        const session = await repo
          .createQueryBuilder('session')
          .where('session.id = :id', { id: sessionId })
          .getOne();

        if (!session) {
          throw new NotFoundException(`Meeting session not found: ${sessionId}`);
        }

        await this.assertHostAccess(session, userId, CanvasPermissionRole.EDITOR);

        if (session.status !== MeetingStatus.ACTIVE) {
          throw new BadRequestException(`Session is not active (current: ${session.status})`);
        }

        const elapsed = this.elapsedSeconds(session.startedAt);
        const result = await repo.update(
          { id: sessionId, status: MeetingStatus.ACTIVE, closingToken: IsNull() },
          {
            status: MeetingStatus.PAUSED,
            totalDurationSeconds: session.totalDurationSeconds + elapsed,
            startedAt: null,
          },
        );
        if (result.affected !== 1) throw new ConflictException('Meeting state changed before it could be paused');
      });
    });

    return this.findSessionOrThrow(sessionId);
  }

  /**
   * Resume a paused meeting session.
   * Only the host may resume.
   */
  async resumeSession(sessionId: string, userId: string): Promise<MeetingSession> {
    await this.dataSource.transaction(async manager => {
      return withAdvisoryLock(manager, `meeting:resume:${sessionId}`, async () => {
        const repo = manager.getRepository(MeetingSession);

        const session = await repo
          .createQueryBuilder('session')
          .where('session.id = :id', { id: sessionId })
          .getOne();

        if (!session) {
          throw new NotFoundException(`Meeting session not found: ${sessionId}`);
        }

        await this.assertHostAccess(session, userId, CanvasPermissionRole.EDITOR);

        if (session.status !== MeetingStatus.PAUSED) {
          throw new BadRequestException(`Session is not paused (current: ${session.status})`);
        }

        if (this.beta?.enabled && Date.now() - session.createdAt.getTime() >= 60 * 60 * 1000) {
          throw new BadRequestException({ code: 'BETA_MEETING_LIMIT', message: 'This beta meeting has reached 60 minutes' });
        }
        await this.beta?.assertCanStartMeeting(manager, userId, session.options?.transcriptEnabled !== false, session.id);

        const result = await repo.update(
          { id: sessionId, status: MeetingStatus.PAUSED, closingToken: IsNull() },
          { status: MeetingStatus.ACTIVE, startedAt: new Date() },
        );
        if (result.affected !== 1) throw new ConflictException('Meeting state changed before it could be resumed');
      });
    });

    return this.findSessionOrThrow(sessionId);
  }

  /**
   * End a meeting session.
   * Finalises total duration, marks the session as ENDED, and optionally
   * generates an AI summary when options.summaryEnabled is true.
   * Only the host may end.
   *
   * #643: pessimistic_write lock으로 크레딧 2배 차감, AI 요약 중복 실행 방지.
   *
   * @param sessionId  - Target session
   * @param userId     - Must be the session host
   * @param onSummary  - Optional callback invoked with summary data for WS broadcast
   */
  async endSession(
    sessionId: string,
    userId: string,
    onSummary?: (summary: MeetingSession['summary']) => void,
    byokApiKey?: string,
    closingToken?: string,
  ): Promise<MeetingSession> {
    // Permission resolution can use the shared pool. Do it before opening the status transaction.
    const authorized = await this.getSessionAsHost(sessionId, userId);
    // #643: lock으로 상태 확인→ENDED 전환을 원자적으로 수행
    const { summaryEnabled } = await this.dataSource.transaction(async manager => {
      return withAdvisoryLock(manager, `meeting:end:${sessionId}`, async () => {
        const repo = manager.getRepository(MeetingSession);

        const query = repo
          .createQueryBuilder('session')
          .where('session.id = :id', { id: sessionId });
        if (closingToken) {
          query.andWhere('session.closingToken = :closingToken AND session.closingLeaseUntil > now()', { closingToken });
          query.setLock('pessimistic_write');
        }
        const session = await query.getOne();

        if (!session) {
          if (closingToken) throw new ConflictException('Meeting close ownership changed');
          throw new NotFoundException(`Meeting session not found: ${sessionId}`);
        }

        if (session.hostUserId !== userId || session.canvasId !== authorized.canvasId) {
          throw new ForbiddenException('Only the host can perform this action');
        }

        if (session.status === MeetingStatus.ENDED) {
          throw new BadRequestException('Session is already ended');
        }

        const additionalSeconds =
          session.status === MeetingStatus.ACTIVE ? this.elapsedSeconds(session.startedAt) : 0;

        await repo.update(sessionId, {
          status: MeetingStatus.ENDED,
          endedAt: new Date(),
          totalDurationSeconds: session.totalDurationSeconds + additionalSeconds,
          ...(closingToken ? { closingToken: null, closingLeaseUntil: null } : {}),
        });

        return { summaryEnabled: session.options.summaryEnabled };
      });
    });

    this.logger.log(`Meeting session ended: ${sessionId}`);

    // Refetch to get canvasId for diagram snapshot (session was locked inside transaction)
    const ended = await this.findSessionOrThrow(sessionId);

    // #104: Capture diagram snapshot (non-fatal)
    try {
      if (ended.options?.agendaMode) {
        await this.captureAgendaDiagramSnapshot(sessionId, ended.canvasId);
      } else {
        await this.captureDiagramSnapshot(sessionId, ended.canvasId);
      }
    } catch (err) {
      this.logger.error(
        `[${sessionId}] Diagram snapshot capture failed: ${(err as Error).message}`,
      );
    }

    // #70: AI summary — true fire-and-forget so endSession returns immediately.
    // #643: summaryEnabled는 트랜잭션 내에서 읽은 값을 사용해 중복 실행을 방지한다.
    if (summaryEnabled) {
      this.logger.log(
        `[${sessionId}] AI summary enabled — starting generation (byok=${!!byokApiKey})`,
      );
      void this.generateAndStoreSummary(sessionId, userId, onSummary, byokApiKey).catch(error => {
        this.logger.error(
          `[${sessionId}] AI summary async path failed: ${error instanceof Error ? error.message : String(error)}`,
        );
      });
    } else {
      this.logger.log(`[${sessionId}] AI summary disabled — skipping`);
    }

    return ended;
  }

  // ============================================================================
  // AI Summary
  // ============================================================================

  /**
   * Generate an AI summary for the full session transcript and persist it.
   * Deducts summary credits from the host's account.
   *
   * Called internally by endSession when summaryEnabled is true.
   */
  private async generateAndStoreSummary(
    sessionId: string,
    userId: string,
    onSummary?: (summary: MeetingSession['summary']) => void,
    byokApiKey?: string,
  ): Promise<void> {
    try {
      // #73 Bug2: Log transcript fetch
      this.logger.debug(
        `[${sessionId}] Summary: client=${byokApiKey ? 'BYOK' : 'system'}`,
      );

      // Fetch full transcript ordered by startMs
      const transcripts = await this.transcriptRepo.findAll({
        where: { sessionId },
        order: { startMs: 'ASC' },
      });

      if (transcripts.length === 0) {
        this.logger.debug(`[${sessionId}] AI summary skipped: no transcript segments`);
        return;
      }

      // #1035: Filter out null/empty text before concatenating to avoid "null" literals
      // in the AI prompt when a transcript segment has no recognized text.
      const fullText = transcripts
        .filter(t => typeof t.text === 'string' && t.text.trim() !== '')
        .map(t => (t.speakerName ? `[${t.speakerName}] ${t.text}` : t.text))
        .join('\n');

      if (!fullText) {
        this.logger.debug(
          `[${sessionId}] AI summary skipped: all transcript segments have empty text`,
        );
        return;
      }

      // Fetch session language for localized summary
      const session = await this.sessionRepo.findOne({ where: { id: sessionId } });
      const lang = session?.language ?? 'ko';
      const langInstruction =
        lang === 'ko'
          ? '반드시 한국어로 요약하세요. 모든 항목을 한국어로 작성하세요.'
          : lang === 'ja'
            ? '日本語で要約してください。'
            : lang === 'zh'
              ? '请用中文撰写摘要。'
              : 'Write the summary in English.';

      const systemPrompt = `You are a meeting summariser. Analyse the transcript and respond ONLY with valid JSON (no markdown):
{
  "decisions": ["<decision 1>", ...],
  "nextActions": ["<action 1>", ...],
  "openIssues": ["<issue 1>", ...]
}
Keep each entry concise (one sentence). Return empty arrays if none found.
${langInstruction}`;

      const raw = await this.structuringProvider.generateText(
        systemPrompt,
        `Summarise this meeting transcript:\n\n${fullText.slice(0, 12000)}`,
        1024,
        byokApiKey,
      );

      if (!raw) {
        this.logger.warn(
          `[${sessionId}] AI summary skipped: no AI client configured (ANTHROPIC_API_KEY missing and no BYOK key)`,
        );
        return;
      }

      const summary = this.parseSummary(raw);

      // Persist summary to the session record
      await this.sessionRepo.update(sessionId, { summary });

      // #70: Deduct summary credits — propagate error (was silent fail)
      if (!byokApiKey && !this.beta?.enabled) {
        await this.creditService.deductCredits(
          userId,
          MEETING_CREDIT_CONFIG.summary,
          'Meeting AI summary',
          { sessionId, source: 'meeting_summary' },
        );
      }

      this.logger.log(`[${sessionId}] AI summary generated`);

      // Notify caller (gateway) so it can broadcast via WS
      if (onSummary) {
        onSummary(summary);
      }
    } catch (error) {
      this.logger.error(
        `[${sessionId}] AI summary generation failed: ${error instanceof Error ? error.message : String(error)}`,
      );
      throw this.normalizeMeetingAiError('summary generation', sessionId, error);
    }
  }

  /**
   * Parse Claude's JSON summary response into a typed object.
   * Returns null on parse failure.
   */
  private parseSummary(raw: string): MeetingSession['summary'] {
    try {
      const cleaned = raw
        .replace(/```(?:json)?\s*/g, '')
        .replace(/```\s*$/g, '')
        .trim();
      const jsonMatch = cleaned.match(/\{[\s\S]*\}/);
      if (!jsonMatch) return null;

      const parsed = JSON.parse(jsonMatch[0]) as {
        decisions?: unknown;
        nextActions?: unknown;
        openIssues?: unknown;
      };

      // #1061: Filter each array to string-only items so malformed LLM JSON
      // (e.g. nested objects, null) cannot pollute the summary payload.
      const toStringArray = (v: unknown): string[] =>
        Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : [];

      return {
        decisions: toStringArray(parsed.decisions),
        nextActions: toStringArray(parsed.nextActions),
        openIssues: toStringArray(parsed.openIssues),
      };
    } catch {
      this.logger.warn('parseSummary: failed to parse JSON');
      return null;
    }
  }

  // ============================================================================
  // #952: Relation Extraction
  // ============================================================================

  /**
   * Extract entities and relationships from the full meeting transcript.
   * Returns suggested nodes and edges for canvas placement.
   */
  async extractRelations(
    sessionId: string,
    userId: string,
    byokApiKey?: string,
  ): Promise<{
    entities: Array<{ id: string; label: string; type: string; description?: string }>;
    relations: Array<{ id: string; source: string; target: string; label: string }>;
    suggestedNodes: Array<{
      id: string;
      type: string;
      x: number;
      y: number;
      width: number;
      height: number;
      data: Record<string, unknown>;
    }>;
    suggestedEdges: Array<{
      id: string;
      fromNode: string;
      toNode: string;
      label?: string;
      fromSide?: string;
      toSide?: string;
    }>;
  }> {
    const session = await this.findSessionOrThrow(sessionId);
    await this.requireCanvasAccess(session.canvasId, userId, CanvasPermissionRole.EDITOR);
    try {
      const transcripts = await this.transcriptRepo.findAll({
        where: { sessionId },
        order: { startMs: 'ASC' },
      });

      if (transcripts.length === 0) {
        throw new BadRequestException('No transcripts found for this session');
      }

      const fullText = transcripts
        .map(t => (t.speakerName ? `[${t.speakerName}] ${t.text}` : t.text))
        .join('\n');

      const lang = session.language ?? 'ko';
      const langInstruction =
        lang === 'ko'
          ? '반드시 한국어로 작성하세요.'
          : lang === 'ja'
            ? '日本語で記述してください。'
            : lang === 'zh'
              ? '请用中文撰写。'
              : 'Write in English.';

      const systemPrompt = `You are an expert at extracting entities and relationships from meeting transcripts.
Analyse the transcript and identify:
1. **Entities**: People, systems, features, tasks, decisions, deadlines — anything that should be a node on a canvas diagram.
2. **Relations**: How entities connect — "depends on", "assigned to", "blocks", "leads to", "part of", etc.

${langInstruction}

Respond with ONLY valid JSON (no markdown fences):
{
  "entities": [
    { "id": "e-1", "label": "Entity Name", "type": "person|system|task|decision|feature|concept", "description": "Brief context from transcript" }
  ],
  "relations": [
    { "id": "r-1", "source": "e-1", "target": "e-2", "label": "relationship label" }
  ]
}

Rules:
- Entity IDs: "e-" prefix + sequential number
- Relation IDs: "r-" prefix + sequential number
- Keep labels concise (2-6 words)
- description is optional, 1 sentence max
- Extract 5-20 entities (focus on the most important)
- Only include relations that are explicitly stated or strongly implied
- Do NOT invent relationships that aren't in the transcript`;

      const raw = await this.structuringProvider.generateText(
        systemPrompt,
        `Extract entities and relationships from this meeting transcript:\n\n${fullText.slice(0, 16000)}`,
        4096,
        byokApiKey,
      );

      if (!raw) {
        throw new BadRequestException('AI is not configured (ANTHROPIC_API_KEY missing)');
      }
      const parsed = this.parseRelationResult(raw);

      // Deduct credits (skip if BYOK)
      if (!byokApiKey) {
        await this.creditService.deductCredits(
          userId,
          MEETING_CREDIT_CONFIG.relationExtraction,
          'Meeting relation extraction',
          { sessionId, source: 'meeting_relation_extraction' },
        );
      }

      this.logger.log(
        `[${sessionId}] Relation extraction complete: ${parsed.entities.length} entities, ${parsed.relations.length} relations`,
      );

      // Convert to suggested nodes/edges with layout
      const suggestedNodes = this.layoutEntities(parsed.entities);
      const suggestedEdges = parsed.relations.map(r => ({
        id: r.id,
        fromNode: r.source,
        toNode: r.target,
        label: r.label,
        fromSide: 'right' as const,
        toSide: 'left' as const,
      }));

      return {
        entities: parsed.entities,
        relations: parsed.relations,
        suggestedNodes,
        suggestedEdges,
      };
    } catch (error) {
      throw this.normalizeMeetingAiError('relation extraction', sessionId, error);
    }
  }

  private normalizeMeetingAiError(operation: string, sessionId: string, error: unknown): Error {
    if (error instanceof BadRequestException || error instanceof NotFoundException) {
      return error;
    }

    this.logger.error(
      `[${sessionId}] Meeting AI operation failed: ${operation} - ${error instanceof Error ? error.message : String(error)}`,
    );

    return new InternalServerErrorException(`Unable to complete ${operation}`);
  }

  private parseRelationResult(raw: string): {
    entities: Array<{ id: string; label: string; type: string; description?: string }>;
    relations: Array<{ id: string; source: string; target: string; label: string }>;
  } {
    try {
      const cleaned = raw
        .replace(/```(?:json)?\s*/g, '')
        .replace(/```\s*$/g, '')
        .trim();
      const jsonMatch = cleaned.match(/\{[\s\S]*\}/);
      if (!jsonMatch) return { entities: [], relations: [] };

      const parsed = JSON.parse(jsonMatch[0]);
      const entities = Array.isArray(parsed.entities)
        ? parsed.entities.filter((e: Record<string, unknown>) => e.id && e.label && e.type)
        : [];
      const relations = Array.isArray(parsed.relations)
        ? parsed.relations.filter(
            (r: Record<string, unknown>) => r.id && r.source && r.target && r.label,
          )
        : [];

      return { entities, relations };
    } catch {
      this.logger.warn('parseRelationResult: failed to parse JSON');
      return { entities: [], relations: [] };
    }
  }

  /** Simple grid layout for extracted entities */
  private layoutEntities(
    entities: Array<{ id: string; label: string; type: string; description?: string }>,
  ): {
    id: string;
    type: string;
    x: number;
    y: number;
    width: number;
    height: number;
    data: { type: string; text: string; label: string; color: string; diagramRole: string };
  }[] {
    const COLS = 4;
    const NODE_W = 220;
    const NODE_H = 100;
    const GAP_X = 60;
    const GAP_Y = 40;

    const TYPE_TO_NODE: Record<string, string> = {
      person: 'org-profile',
      system: 'text',
      task: 'flowchart-process',
      decision: 'flowchart-decision',
      feature: 'text',
      concept: 'mindmap-branch',
    };

    const TYPE_TO_COLOR: Record<string, string> = {
      person: '1',
      system: '2',
      task: '3',
      decision: '4',
      feature: '5',
      concept: '6',
    };

    return entities.map((e, i) => ({
      id: e.id,
      type: TYPE_TO_NODE[e.type] ?? 'text',
      x: (i % COLS) * (NODE_W + GAP_X),
      y: Math.floor(i / COLS) * (NODE_H + GAP_Y),
      width: NODE_W,
      height: NODE_H,
      data: {
        type: TYPE_TO_NODE[e.type] ?? 'text',
        text: e.description ? `${e.label}\n${e.description}` : e.label,
        label: e.label,
        color: TYPE_TO_COLOR[e.type] ?? '1',
        diagramRole: e.type,
      },
    }));
  }

  // ============================================================================
  // Transcript
  // ============================================================================

  /**
   * Persist a single transcript segment for a session.
   */
  async addTranscript(
    sessionId: string,
    dto: AddTranscriptDto & { idempotencyKey?: string },
    recordingChunkId?: string,
  ): Promise<MeetingTranscript> {
    if (this.beta?.enabled && !recordingChunkId) {
      throw new ForbiddenException({ code: 'BETA_AUDIO_REQUIRED', message: 'Beta transcription requires server-processed audio' });
    }
    const saved = await this.dataSource.transaction(async manager => {
      return withAdvisoryLock(manager, `meeting:transcript:${sessionId}`, async () => {
        const query = manager
          .getRepository(MeetingSession)
          .createQueryBuilder('session')
          .where('session.id = :sessionId', { sessionId });
        // The server-generated chunk ID identifies work already accepted into the audio queue.
        if (!recordingChunkId) {
          await manager.query('SELECT pg_advisory_xact_lock_shared(hashtextextended($1, 0))', [meetingCloseKey(sessionId)]);
          query.addSelect('session.closingToken');
        }
        const session = await query.getOne();

        if (!session) {
          throw new NotFoundException(`Meeting session not found: ${sessionId}`);
        }

        if (session.status === MeetingStatus.ENDED) {
          throw new BadRequestException('Cannot add transcript to an ended session');
        }
        if (!recordingChunkId && session.closingToken) throw new ConflictException('Meeting is finishing');

        const startMs = this.normalizeTranscriptMs(dto.startMs, session.startedAt);
        const rawEndMs = this.normalizeTranscriptMs(dto.endMs, session.startedAt);
        const endMs = Math.max(startMs, rawEndMs);

        // Queued audio retries reuse a server-generated ID. Separate microphones
        // may produce identical words at the same elapsed time.
        const existing = await manager.getRepository(MeetingTranscript).findOne({
          where: recordingChunkId ? { sessionId, id: recordingChunkId } : {
            sessionId, text: dto.text, startMs, speakerId: dto.speakerId ?? IsNull(), speakerName: dto.speakerName ?? IsNull(),
          },
        });
        if (existing) {
          this.logger.debug(
            `[${sessionId}] Duplicate transcript skipped (key=${dto.idempotencyKey ?? 'none'}, startMs=${dto.startMs})`,
          );
          return { transcript: existing, agendaChanged: false };
        }

        const transcript = this.transcriptRepo.build({
          ...(recordingChunkId ? { id: recordingChunkId } : {}),
          sessionId,
          speakerId: dto.speakerId ?? null,
          speakerName: dto.speakerName ?? null,
          speakerColor: dto.speakerColor ?? null,
          text: dto.text,
          startMs,
          endMs,
          confidence: dto.confidence ?? 0,
          isStructured: dto.isStructured ?? false,
        });

        return {
          transcript: await manager.getRepository(MeetingTranscript).save(transcript),
          agendaChanged: session.options?.agendaMode === true,
        };
      });
    });
    if (saved.agendaChanged && saved.transcript.text.trim()) {
      this.events?.emit(MEETING_TRANSCRIPT_PERSISTED, sessionId);
    }
    return saved.transcript;
  }

  private normalizeTranscriptMs(value: number, sessionStartedAt: Date | null): number {
    const numeric = Number(value);
    if (!Number.isFinite(numeric)) return 0;

    // Older STT clients sent epoch timestamps. Transcript offsets are stored and
    // displayed as elapsed milliseconds from meeting start; converting here also
    // protects databases whose existing column is still integer.
    const maybeEpochMs = numeric > 24 * 60 * 60 * 1000;
    const normalized =
      maybeEpochMs && sessionStartedAt ? numeric - sessionStartedAt.getTime() : numeric;

    return Math.max(0, Math.round(normalized));
  }

  // ============================================================================
  // Queries
  // ============================================================================

  /**
   * Return a session by ID (throws 404 if missing).
   */
  async getSession(sessionId: string): Promise<MeetingSession> {
    return this.findSessionOrThrow(sessionId);
  }

  /**
   * Return all sessions for a given canvas, newest first.
   */
  async getSessionsByCanvas(canvasId: string): Promise<MeetingSession[]> {
    return this.sessionRepo.findAll({
      where: { canvasId },
      order: { createdAt: 'DESC' },
    });
  }

  /**
   * Return all transcript segments for a session, ordered by startMs.
   */
  async getTranscripts(sessionId: string): Promise<MeetingTranscript[]> {
    const transcripts = await this.transcriptRepo.findAll({
      where: { sessionId },
      order: { startMs: 'ASC' },
    });

    return transcripts.map(transcript => ({
      ...transcript,
      startMs: Number(transcript.startMs),
      endMs: Number(transcript.endMs),
    }));
  }

  async getTranscriptTurns(sessionId: string, ids: string[]): Promise<MeetingTurn[]> {
    const savedIds = [...new Set(ids)].filter(id => /^[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(id));
    if (!savedIds.length) return [];
    const rows = await this.transcriptRepo.findAll({
      where: { sessionId, id: In(savedIds) },
      select: { id: true, startMs: true, text: true, speakerId: true, speakerName: true },
      order: { startMs: 'ASC', createdAt: 'ASC', id: 'ASC' },
    });
    return rows.map(({ id, startMs, text, speakerId, speakerName }) => ({
      id, startMs: Number(startMs), text, speakerId, speakerName,
    }));
  }

  async exportMeetingMinutesMarkdown(
    sessionId: string,
    userId: string,
  ): Promise<{ filename: string; content: string }> {
    const session = await this.getSessionAsHost(sessionId, userId, CanvasPermissionRole.VIEWER);

    const transcripts = await this.getTranscripts(sessionId);
    const title = this.sanitizeMarkdownInline(session.title) || 'Meeting minutes';
    const filenameBase = this.slugifyFilename(session.title) || 'meeting-minutes';

    const lines: string[] = [
      `# ${title}`,
      '',
      '## Details',
      `- **Status:** ${session.status}`,
      `- **Language:** ${session.language}`,
      `- **Started:** ${this.formatDateTime(session.startedAt)}`,
      `- **Ended:** ${this.formatDateTime(session.endedAt)}`,
      `- **Duration:** ${this.formatDuration(session.totalDurationSeconds)}`,
      `- **Credits Used:** ${session.creditsUsed}`,
      '',
      '## Summary',
      '',
    ];

    this.appendSummarySection(lines, 'Decisions', session.summary?.decisions ?? []);
    this.appendSummarySection(lines, 'Next Actions', session.summary?.nextActions ?? []);
    this.appendSummarySection(lines, 'Open Issues', session.summary?.openIssues ?? []);

    lines.push('## Transcript', '');

    if (transcripts.length === 0) {
      lines.push('_No transcript segments._');
    } else {
      for (const transcript of transcripts) {
        const offset = this.formatOffset(transcript.startMs);
        const speaker = this.sanitizeMarkdownInline(transcript.speakerName ?? '');
        const text = this.sanitizeMarkdownInline(transcript.text);
        const prefix = speaker ? `**${speaker}:** ` : '';
        lines.push(`- \`[${offset}]\` ${prefix}${text}`);
      }
    }

    lines.push('');

    return {
      filename: `${filenameBase}.md`,
      content: lines.join('\n'),
    };
  }

  // ============================================================================
  // Meeting History (#104)
  // ============================================================================

  /**
   * Get paginated meeting history for a canvas with host info and transcript counts.
   */
  async getMeetingHistory(
    canvasId: string,
    options: {
      page?: number | undefined;
      limit?: number | undefined;
      status?: MeetingStatus | undefined;
    } = {},
  ): Promise<{
    items: Array<{
      id: string;
      canvasId: string;
      title: string;
      status: MeetingStatus;
      hostUserId: string;
      hostName: string | null;
      language: string;
      totalDurationSeconds: number;
      transcriptCount: number;
      creditsUsed: number;
      hasDiagramSnapshot: boolean;
      agendaMode?: boolean;
      hasSummary: boolean;
      summary: { decisions: string[]; nextActions: string[]; openIssues: string[] } | null;
      startedAt: Date | null;
      endedAt: Date | null;
      createdAt: Date;
    }>;
    total: number;
    page: number;
    limit: number;
  }> {
    const normalizedPage = Number(options.page);
    const normalizedLimit = Number(options.limit);

    return this.sessionRepo.getMeetingHistoryPage(canvasId, {
      page: Number.isFinite(normalizedPage) && normalizedPage > 0 ? Math.floor(normalizedPage) : 1,
      limit:
        Number.isFinite(normalizedLimit) && normalizedLimit > 0
          ? Math.floor(normalizedLimit)
          : undefined,
      status: options.status,
    });
  }

  /**
   * Save a diagram snapshot (canvas nodes/edges) for a meeting session.
   * Typically called when a meeting ends to capture the current state.
   */
  async saveDiagramSnapshot(
    sessionId: string,
    snapshot: { nodes: CanvasNode[]; edges: CanvasEdge[] },
  ): Promise<void> {
    const session = await this.findSessionOrThrow(sessionId);
    await this.sessionRepo.update(session.id, { diagramSnapshot: snapshot });
    this.logger.log(`Diagram snapshot saved for session ${sessionId}`);
  }

  /**
   * Auto-capture the canvas state as a diagram snapshot when a meeting ends.
   */
  async captureDiagramSnapshot(sessionId: string, canvasId: string): Promise<void> {
    const canvas = await this.canvasRepo.findCanvasNodes(canvasId);
    if (!canvas) return;
    await this.saveDiagramSnapshot(sessionId, {
      nodes: canvas.nodes ?? [],
      edges: canvas.edges ?? [],
    });
  }

  private async captureAgendaDiagramSnapshot(sessionId: string, canvasId: string): Promise<void> {
    await this.dataSource.transaction(async manager => {
      // Use the same row lock as CanvasService.commitGraph, acquired after inference.
      await manager.query('SELECT "id" FROM "canvases" WHERE "id" = $1 FOR UPDATE', [canvasId]);
      const canvas = await manager.getRepository(Canvas).findOne({
        where: { id: canvasId }, select: { id: true, nodes: true, edges: true },
      });
      if (!canvas) return;
      await manager.getRepository(MeetingSession).update(sessionId, {
        diagramSnapshot: { nodes: canvas.nodes ?? [], edges: canvas.edges ?? [] },
      });
    });
  }

  /**
   * Get diagram snapshot for a meeting session.
   */
  async getDiagramSnapshot(
    sessionId: string,
  ): Promise<{ nodes: CanvasNode[]; edges: CanvasEdge[] } | null> {
    const session = await this.findSessionOrThrow(sessionId);
    const snapshot = session.diagramSnapshot as
      | { nodes: CanvasNode[]; edges: CanvasEdge[] }
      | Record<string, never>
      | null;

    if (!snapshot || !Object.keys(snapshot).length) {
      return null;
    }

    if (!('nodes' in snapshot) || !('edges' in snapshot)) {
      return null;
    }

    return snapshot as { nodes: CanvasNode[]; edges: CanvasEdge[] };
  }

  // ============================================================================
  // Private helpers
  // ============================================================================

  async requireCanvasAccess(canvasId: string, userId: string, role: CanvasPermissionRole): Promise<void> {
    if (!(await this.permissions.checkCanvasPermission(userId, canvasId, role))) {
      throw new ForbiddenException('You do not have permission to access this meeting canvas');
    }
  }

  /** Resolve a session for its host, using the host's current canvas access. */
  async getSessionAsHost(
    sessionId: string,
    userId: string,
    role = CanvasPermissionRole.EDITOR,
  ): Promise<MeetingSession> {
    const session = await this.findSessionOrThrow(sessionId);
    await this.assertHostAccess(session, userId, role);
    return session;
  }

  private async findSessionOrThrow(sessionId: string): Promise<MeetingSession> {
    const session = await this.sessionRepo.findOne({ where: { id: sessionId } });
    if (!session) {
      throw new NotFoundException(`Meeting session not found: ${sessionId}`);
    }
    return session;
  }

  private async assertHostAccess(session: MeetingSession, userId: string, role: CanvasPermissionRole): Promise<void> {
    if (session.hostUserId !== userId) {
      throw new ForbiddenException('Only the host can perform this action');
    }
    await this.requireCanvasAccess(session.canvasId, userId, role);
  }

  /**
   * Calculate elapsed seconds from a given start time to now.
   * Returns 0 if startedAt is null.
   */
  private elapsedSeconds(startedAt: Date | null): number {
    if (!startedAt) return 0;
    return Math.floor((Date.now() - new Date(startedAt).getTime()) / 1000);
  }

  private appendSummarySection(lines: string[], heading: string, items: string[]): void {
    lines.push(`### ${heading}`);
    if (items.length === 0) {
      lines.push('_None._', '');
      return;
    }
    for (const item of items) {
      lines.push(`- ${this.sanitizeMarkdownInline(item)}`);
    }
    lines.push('');
  }

  private sanitizeMarkdownInline(value: string): string {
    return value.replace(/\s+/g, ' ').trim();
  }

  private slugifyFilename(value: string): string {
    return value
      .normalize('NFKD')
      .replace(/[^\w\s-]/g, '')
      .trim()
      .toLowerCase()
      .replace(/\s+/g, '-')
      .replace(/-+/g, '-')
      .slice(0, 80);
  }

  private formatDateTime(value: Date | null): string {
    return value ? value.toISOString() : 'N/A';
  }

  private formatDuration(totalSeconds: number): string {
    const seconds = Math.max(0, Math.floor(totalSeconds));
    const hours = Math.floor(seconds / 3600);
    const minutes = Math.floor((seconds % 3600) / 60);
    const remainingSeconds = seconds % 60;
    const parts: string[] = [];
    if (hours > 0) parts.push(`${hours}h`);
    if (minutes > 0) parts.push(`${minutes}m`);
    if (parts.length === 0 || remainingSeconds > 0) parts.push(`${remainingSeconds}s`);
    return parts.join(' ');
  }

  private formatOffset(offsetMs: number): string {
    const totalSeconds = Math.max(0, Math.floor(offsetMs / 1000));
    const hours = Math.floor(totalSeconds / 3600);
    const minutes = Math.floor((totalSeconds % 3600) / 60);
    const seconds = totalSeconds % 60;
    const two = (n: number): string => String(n).padStart(2, '0');
    return hours > 0
      ? `${two(hours)}:${two(minutes)}:${two(seconds)}`
      : `${two(minutes)}:${two(seconds)}`;
  }

  // ============================================================================
  // Transcript full-text search (#52)
  // ============================================================================

  /**
   * Full-text search across transcripts the user owns (via session→canvas owner).
   * Uses PostgreSQL tsvector with 'simple' config for Korean support.
   *
   * @param userId - authenticated user
   * @param query - search keyword(s)
   * @param options - pagination + optional canvasId filter
   */
  async searchTranscripts(
    userId: string,
    query: string,
    options: {
      canvasId?: string | undefined;
      page?: number | undefined;
      limit?: number | undefined;
    } = {},
  ): Promise<{
    items: Array<{
      id: string;
      sessionId: string;
      canvasId: string;
      speakerName: string | null;
      text: string;
      highlight: string;
      startMs: number;
      endMs: number;
      rank: number;
      createdAt: Date;
    }>;
    total: number;
    page: number;
    limit: number;
  }> {
    const page = options.page || 1;
    const limit = options.limit;

    // Convert user query to tsquery: split on whitespace, join with &
    const sanitized = query.replace(/[^\w\sㄱ-ㅎㅏ-ㅣ가-힣]/g, ' ').trim();
    if (!sanitized) {
      return { items: [], total: 0, page, limit: Math.min(limit || 20, 100) };
    }
    const tsQuery = sanitized
      .split(/\s+/)
      .map(t => `${t}:*`)
      .join(' & ');

    return this.transcriptRepo.searchTranscripts(userId, tsQuery, { ...options, page, limit });
  }

  // ============================================================================
  // Recording (#186)
  // ============================================================================

  /** Allowed MIME types for meeting recordings */
  private static readonly ALLOWED_RECORDING_MIMES = [
    'audio/webm',
    'audio/webm;codecs=opus',
    'audio/ogg',
    'audio/ogg;codecs=opus',
    'video/webm',
    'video/webm;codecs=vp8',
    'video/webm;codecs=vp9',
  ];

  /** Max recording size: 500 MB */
  private static readonly MAX_RECORDING_BYTES = 500 * 1024 * 1024;
  /** Recording upload URL TTL (15 min) */
  private static readonly RECORDING_UPLOAD_URL_EXPIRES_IN = 900;
  private static readonly RECORDING_KEY_PREFIX = 'meeting-recordings/';

  private normalizeRecordingMime(rawMimeType: string | undefined): string {
    const candidate = (rawMimeType ?? '').trim().toLowerCase();
    if (!candidate) {
      return 'audio/webm;codecs=opus';
    }

    const baseMime = candidate.split(';')[0]!.trim();
    const isAllowed = MeetingService.ALLOWED_RECORDING_MIMES.some(
      m => (m.split(';')[0] ?? '').trim() === baseMime,
    );
    if (!isAllowed) {
      throw new BadRequestException(
        `Unsupported recording format: "${rawMimeType}". Use WebM or Ogg/Opus.`,
      );
    }

    return baseMime === 'video/webm' ? 'video/webm' : baseMime;
  }

  private buildRecordingObjectKey(sessionId: string, existingKey?: string | null): string {
    if (existingKey?.startsWith(MeetingService.RECORDING_KEY_PREFIX)) {
      return existingKey;
    }
    return `${MeetingService.RECORDING_KEY_PREFIX}${sessionId}.webm`;
  }

  private resolveUploadObjectKey(sessionId: string, objectKey?: string): string {
    if (!objectKey) {
      return this.buildRecordingObjectKey(sessionId);
    }

    if (!objectKey.startsWith(MeetingService.RECORDING_KEY_PREFIX)) {
      throw new BadRequestException('Invalid recording object key');
    }

    const filename = objectKey.slice(MeetingService.RECORDING_KEY_PREFIX.length);
    const expectedPrefix = `${sessionId}.`;
    if (!filename || filename.includes('/') || !filename.startsWith(expectedPrefix)) {
      throw new BadRequestException('Invalid recording object key');
    }
    if (!/\.(webm|ogg)$/i.test(filename)) {
      throw new BadRequestException('Unsupported recording key extension');
    }

    return objectKey;
  }

  /**
   * Generate a presigned PUT URL for direct browser upload.
   * Returns target objectKey so the client can call commit afterward.
   */
  async getRecordingUploadUrl(
    sessionId: string,
    userId: string,
    mimeType?: string,
  ): Promise<RecordingUploadUrlResponse> {
    const session = await this.getSessionAsHost(sessionId, userId);

    const normalizedMimeType = this.normalizeRecordingMime(mimeType);
    const objectKey = this.buildRecordingObjectKey(sessionId, session.recordingUrl);

    let uploadUrl: string;
    try {
      uploadUrl = await this.storageService.getUploadUrl(objectKey, {
        contentType: normalizedMimeType,
        expiresIn: MeetingService.RECORDING_UPLOAD_URL_EXPIRES_IN,
      });
    } catch (err) {
      this.logger.error(
        `Failed to generate recording upload URL: session=${sessionId} key=${objectKey} — ${err instanceof Error ? err.message : String(err)}`,
      );
      throw new BadRequestException('직접 업로드를 사용할 수 없습니다. 기존 multipart 업로드를 사용하세요.');
    }

    return {
      uploadUrl,
      objectKey,
      expiresIn: MeetingService.RECORDING_UPLOAD_URL_EXPIRES_IN,
      contentType: normalizedMimeType,
    };
  }

  /**
   * Commit a direct upload by validating object key and persisting recordingUrl.
   */
  async commitRecordingUpload(
    sessionId: string,
    userId: string,
    payload: CommitRecordingUploadDto,
  ): Promise<MeetingSession> {
    await this.getSessionAsHost(sessionId, userId);

    const objectKey = this.resolveUploadObjectKey(sessionId, payload.objectKey);

    if (payload.sizeBytes !== undefined && payload.sizeBytes > MeetingService.MAX_RECORDING_BYTES) {
      throw new BadRequestException(
        `Recording file too large (max ${MeetingService.MAX_RECORDING_BYTES / 1024 / 1024} MB)`,
      );
    }

    if (payload.mimeType) {
      this.normalizeRecordingMime(payload.mimeType);
    }

    const exists = await this.storageService.fileExists(objectKey);
    if (!exists) {
      throw new ConflictException('녹음 파일이 아직 업로드되지 않았습니다. 잠시 후 다시 시도하세요.');
    }

    await this.sessionRepo.update(sessionId, { recordingUrl: objectKey });
    this.logger.log(`Recording upload committed: session=${sessionId} key=${objectKey}`);

    return this.findSessionOrThrow(sessionId);
  }

  /**
   * Upload a recording file to storage and persist the object key.
   * Only the session host may upload. Overwrites any previous recording.
   *
   * @returns the updated MeetingSession
   */
  async uploadRecording(
    sessionId: string,
    userId: string,
    file: Express.Multer.File,
  ): Promise<MeetingSession> {
    const session = await this.getSessionAsHost(sessionId, userId);

    if (file.size > MeetingService.MAX_RECORDING_BYTES) {
      throw new BadRequestException(
        `Recording file too large (max ${MeetingService.MAX_RECORDING_BYTES / 1024 / 1024} MB)`,
      );
    }

    const normalizedMime = this.normalizeRecordingMime(file.mimetype);
    const ext = normalizedMime.includes('ogg') ? '.ogg' : '.webm';
    const existingObjectKey = this.buildRecordingObjectKey(sessionId, session.recordingUrl);
    const objectKey = existingObjectKey.replace(/\.[^./]+$/, `${ext}`);

    try {
      await this.storageService.uploadBuffer(file.buffer, {
        key: objectKey,
        mimeType: file.mimetype,
        isPublic: false,
      });
    } catch (err) {
      this.logger.error(
        `Failed to upload recording to storage: session=${sessionId} key=${objectKey} — ${err instanceof Error ? err.message : String(err)}`,
      );
      throw new InternalServerErrorException('Recording upload failed. Please try again.');
    }

    await this.sessionRepo.update(sessionId, { recordingUrl: objectKey });

    this.logger.log(`Recording saved: session=${sessionId} key=${objectKey} size=${file.size}`);
    return this.findSessionOrThrow(sessionId);
  }

  /**
   * Generate a presigned download URL for the recording (1-hour validity).
   * Only the session host may access.
   *
   * @returns { url, expiresIn }
   */
  async getRecordingUrl(
    sessionId: string,
    userId: string,
  ): Promise<{ url: string; expiresIn: number }> {
    const session = await this.getSessionAsHost(sessionId, userId, CanvasPermissionRole.VIEWER);

    if (!session.recordingUrl) {
      throw new NotFoundException(`No recording found for session "${sessionId}"`);
    }

    const expiresIn = 3600; // 1 hour
    let url: string;
    try {
      url = await this.storageService.getSignedUrl(session.recordingUrl, expiresIn);
    } catch (err) {
      this.logger.error(
        `Failed to generate signed URL: session=${sessionId} key=${session.recordingUrl} — ${err instanceof Error ? err.message : String(err)}`,
      );
      throw new InternalServerErrorException('Could not generate recording URL. Please try again.');
    }

    return { url, expiresIn };
  }

  /**
   * Delete the recording from storage and clear recordingUrl.
   * Only the session host may delete.
   */
  async deleteRecording(sessionId: string, userId: string): Promise<void> {
    const session = await this.getSessionAsHost(sessionId, userId);

    if (!session.recordingUrl) {
      throw new NotFoundException(`No recording found for session "${sessionId}"`);
    }

    try {
      await this.storageService.deleteFile(session.recordingUrl);
    } catch (err) {
      this.logger.warn(
        `Failed to delete recording from storage: ${err instanceof Error ? err.message : String(err)}`,
      );
    }

    await this.sessionRepo.update(sessionId, { recordingUrl: null });
    this.logger.log(`Recording deleted: session=${sessionId}`);
  }
}
