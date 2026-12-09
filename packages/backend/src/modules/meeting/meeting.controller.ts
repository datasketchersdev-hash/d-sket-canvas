import {
  Controller,
  Get,
  Post,
  Delete,
  Param,
  Query,
  Body,
  HttpCode,
  HttpStatus,
  ParseUUIDPipe,
  Logger,
  UseInterceptors,
  UploadedFile,
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Optional,
  UseGuards,
  Res,
} from '@nestjs/common';
import type { Response } from 'express';
import { FileInterceptor } from '@nestjs/platform-express';
import {
  ApiTags,
  ApiOperation,
  ApiResponse,
  ApiBearerAuth,
  ApiParam,
  ApiBody,
  ApiConsumes,
} from '@nestjs/swagger';
import { Public } from '../auth/decorators';
import { MeetingService, StartSessionOptions, AddTranscriptDto } from './meeting.service';
import { MeetingStructuringEventService } from './meeting-structuring-event.service';
import { MeetingDiagramService } from './meeting-diagram.service';
import { MeetingTerminationService } from './meeting-termination.service';
import { MeetingTemplateService } from './meeting-template.service';
import { CreateMeetingTemplateDto } from './dto/meeting-template.dto';
import { TranscriptBufferService } from './transcript-buffer.service';
import { CanvasSTTProvider } from '../../common/stt/providers/canvas-stt.provider';
import { WhisperProvider } from '../../common/stt/providers/whisper.provider';
import { MeetingAudioSttQueueService } from './meeting-audio-stt-queue.service';
import { MockSTTProvider } from '../../mock/mock-stt.provider';
import {
  IsString,
  IsNotEmpty,
  IsOptional,
  IsUUID,
  IsNumber,
  IsBoolean,
  IsIn,
  IsArray,
  ArrayMinSize,
  ArrayMaxSize,
  ValidateNested,
} from 'class-validator';
import { SkipThrottle, Throttle } from '@nestjs/throttler';
import { Type } from 'class-transformer';
import { SaveDiagramSnapshotDto, GetMeetingHistoryQueryDto } from './dto/meeting.dto';
import { MeetingStatus } from '../../entities/meeting-session.entity';
import { CanvasPermissionRole } from '../../entities/canvas-permission.entity';
import { SearchTranscriptsQueryDto } from './dto/search-transcripts-query.dto';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { ServerEvents } from '../../gateways/dto/canvas-events.dto';

interface AudioIngestMetadata {
  recordingSpeaker?: string | undefined;
  sourceId?: string | undefined;
  chunkSeq?: number | undefined;
  clientCapturedAt?: number | undefined;
  clientDurationMs?: number | undefined;
  mimeType?: string | undefined;
  providerHint?: string | undefined;
  chunkHash?: string | undefined;
  retransmit?: boolean | undefined;
}

interface AudioStatusPayload extends AudioIngestMetadata {
  sessionId: string;
  event: string;
  provider?: string;
  reason?: string;
  text?: string;
  durationMs?: number;
}


function parseAudioMeta(raw: Record<string, unknown> | undefined): AudioIngestMetadata {
  if (!raw) return {};

  const parseNum = (v: unknown): number | undefined => {
    const n = Number(v);
    return Number.isFinite(n) ? n : undefined;
  };

  const retransmitValue = raw.retransmit;
  const parseBool = (v: unknown): boolean | undefined => {
    if (typeof v === 'boolean') return v;
    if (typeof v === 'string') {
      if (/^(true|1|yes)$/i.test(v)) return true;
      if (/^(false|0|no)$/i.test(v)) return false;
    }
    return undefined;
  };

  return {
    ...(typeof raw.sourceId === 'string' && /^[a-zA-Z0-9_-]{1,128}$/.test(raw.sourceId)
      ? { sourceId: raw.sourceId } : {}),
    recordingSpeaker: typeof raw.recordingSpeaker === 'string' ? raw.recordingSpeaker.trim().slice(0, 80) : undefined,
    chunkSeq: parseNum(raw.voiceChunkSeq ?? raw.chunkSeq),
    clientCapturedAt: parseNum(raw.clientCapturedAt),
    clientDurationMs: parseNum(raw.clientDurationMs),
    mimeType: typeof raw.mimeType === 'string' ? raw.mimeType.trim() : undefined,
    providerHint: typeof raw.providerHint === 'string' ? raw.providerHint.trim() : undefined,
    chunkHash: typeof raw.chunkHash === 'string' ? raw.chunkHash.trim() : undefined,
    retransmit: parseBool(retransmitValue),
  };
}

class StartSessionOptionsDto {
  @IsOptional()
  @IsBoolean()
  transcriptEnabled?: boolean;

  @IsOptional()
  @IsBoolean()
  summaryEnabled?: boolean;

  @IsOptional()
  @IsBoolean()
  mindmapMode?: boolean;

  @IsOptional()
  @IsBoolean()
  agendaMode?: boolean;
}

class StartSessionDto {
  @IsString()
  @IsNotEmpty()
  @IsUUID('4')
  canvasId!: string;

  @IsString()
  @IsNotEmpty()
  title!: string;

  @IsOptional()
  @IsString()
  // #1013: Whitelist allowed languages to prevent arbitrary values from reaching STT provider
  @IsIn(['ko', 'en', 'ja', 'zh', 'es', 'fr', 'de', 'pt', 'ru', 'ar'])
  language?: string;

  @IsOptional()
  @ValidateNested()
  @Type(() => StartSessionOptionsDto)
  options?: StartSessionOptions;
}

class AddTranscriptRestDto implements AddTranscriptDto {
  @IsString()
  @IsNotEmpty()
  text!: string;

  @IsNumber()
  startMs!: number;

  @IsNumber()
  endMs!: number;

  @IsOptional()
  @IsNumber()
  confidence?: number;

  @IsOptional()
  @IsString()
  speakerId?: string | null;

  @IsOptional()
  @IsString()
  speakerName?: string | null;

  @IsOptional()
  @IsString()
  speakerColor?: string | null;

  @IsOptional()
  @IsBoolean()
  isStructured?: boolean;

  @IsOptional()
  @IsBoolean()
  mindmapMode?: boolean;
}

/** Single item in a batch transcript replay request (#1175) */
class TranscriptBatchItemDto {
  @IsString()
  @IsNotEmpty()
  text!: string;

  @IsNumber()
  startMs!: number;

  @IsNumber()
  endMs!: number;

  @IsOptional()
  @IsString()
  speakerId?: string;

  @IsOptional()
  @IsString()
  speakerName?: string;

  @IsOptional()
  @IsString()
  speakerColor?: string;
}

/** Body for POST /:sessionId/transcript-batch (#1175) */
class TranscriptBatchReplayDto {
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(500)
  @ValidateNested({ each: true })
  @Type(() => TranscriptBatchItemDto)
  transcripts!: TranscriptBatchItemDto[];
}

class RecordingUploadUrlRequestDto {
  @IsOptional()
  @IsString()
  mimeType?: string;
}

class CommitRecordingUploadRequestDto {
  @IsOptional()
  @IsString()
  objectKey?: string;

  @IsOptional()
  @IsString()
  mimeType?: string;

  @IsOptional()
  @IsNumber()
  sizeBytes?: number;
}

/**
 * MeetingController
 *
 * REST endpoints for meeting session management.
 * All routes require JWT authentication (global JwtAuthGuard).
 *
 * Base path: /api/v1/meeting
 */
// #715: Explicit class-level guard (@Public() on individual routes still bypasses this)
@ApiTags('Meeting')
@ApiBearerAuth('JWT-auth')
@UseGuards(JwtAuthGuard)
@Controller('meeting')
@SkipThrottle({ global: true, auth: true, ai: true, webhook: true })
export class MeetingController {
  private readonly logger = new Logger(MeetingController.name);

  constructor(
    private readonly meetingService: MeetingService,
    private readonly transcriptBufferService: TranscriptBufferService,
    private readonly meetingDiagrams: MeetingDiagramService,
    private readonly canvasSTTProvider: CanvasSTTProvider,
    private readonly whisperProvider: WhisperProvider,
    private readonly audioQueue: MeetingAudioSttQueueService,
    @Optional() private readonly mockSTTProvider: MockSTTProvider,
    private readonly meetingTemplateService: MeetingTemplateService,
    private readonly structuringEventService: MeetingStructuringEventService,
    private readonly eventEmitter: EventEmitter2,
    private readonly termination: MeetingTerminationService,
  ) {}

  private emitAudioStatus(sessionId: string, payload: AudioStatusPayload): void {
    this.eventEmitter.emit('meeting.audio.status', payload);
  }

  private asIngestResult(result: { jobId: string; status: 'queued' | 'rejected' | 'skipped'; reason?: string | undefined }) {
    return result;
  }

  /**
   * GET /meeting/health
   * Whisper STT 서버 헬스체크 (인증 불필요)
   */
  @Get('health')
  @Public()
  @ApiOperation({ summary: 'STT 헬스체크' })
  @ApiResponse({ status: 200, description: 'STT 서버 상태 (canvas-stt → whisper 순)' })
  async health(): Promise<{ status: string; engine: string; fixture?: string | null }> {
    // #1276: mock STT 모드
    if (this.mockSTTProvider && process.env.USE_MOCK_STT === 'true') {
      return { status: 'ok', engine: 'mock-stt', fixture: this.mockSTTProvider.getFixtureId() };
    }
    const canvasOk = await this.canvasSTTProvider.isAvailable();
    if (canvasOk) {
      return { status: 'ok', engine: 'canvas-stt' };
    }
    const whisperOk = await this.whisperProvider.isAvailable();
    return { status: whisperOk ? 'ok' : 'unavailable', engine: whisperOk ? 'whisper' : 'none' };
  }

  /**
   * POST /meeting/start
   * Create and start a new meeting session for a canvas.
   */
  @Post('start')
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({ summary: '회의 세션 시작', description: '새 회의 세션을 생성하고 시작합니다.' })
  @ApiBody({ type: StartSessionDto })
  @ApiResponse({ status: 201, description: '세션이 생성되어 ACTIVE 상태로 반환됩니다.' })
  async startSession(
    @CurrentUser('id') userId: string,
    @Body() body: StartSessionDto,
  ): Promise<unknown> {
    const session = await this.meetingService.startSession(
      userId,
      body.canvasId,
      body.title,
      body.language,
      body.options,
    );
    if (!session.options?.agendaMode) {
      await this.transcriptBufferService.initSession(session.id, body.options?.mindmapMode);
    }
    return session;
  }

  /**
   * POST /meeting/:sessionId/pause
   * Pause an active meeting session.
   */
  @Post(':sessionId/pause')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: '회의 세션 일시정지' })
  @ApiParam({ name: 'sessionId', type: 'string', format: 'uuid' })
  @ApiResponse({ status: 200, description: '세션이 PAUSED 상태로 업데이트됩니다.' })
  async pauseSession(
    @Param('sessionId', ParseUUIDPipe) sessionId: string,
    @CurrentUser('id') userId: string,
  ): Promise<unknown> {
    return this.meetingService.pauseSession(sessionId, userId);
  }

  /**
   * POST /meeting/:sessionId/resume
   * Resume a paused meeting session.
   */
  @Post(':sessionId/resume')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: '회의 세션 재개' })
  @ApiParam({ name: 'sessionId', type: 'string', format: 'uuid' })
  @ApiResponse({ status: 200, description: '세션이 ACTIVE 상태로 업데이트됩니다.' })
  async resumeSession(
    @Param('sessionId', ParseUUIDPipe) sessionId: string,
    @CurrentUser('id') userId: string,
  ): Promise<unknown> {
    return this.meetingService.resumeSession(sessionId, userId);
  }

  /**
   * POST /meeting/:sessionId/end
   * End a meeting session and finalise duration.
   */
  @Post(':sessionId/end')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: '회의 세션 종료' })
  @ApiParam({ name: 'sessionId', type: 'string', format: 'uuid' })
  @ApiResponse({ status: 200, description: '세션이 ENDED 상태로 업데이트됩니다.' })
  async endSession(
    @Param('sessionId', ParseUUIDPipe) sessionId: string,
    @CurrentUser('id') userId: string,
  ): Promise<unknown> {
    return this.termination.end(sessionId, userId);
  }

  /**
   * POST /meeting/:sessionId/transcript
   * REST 폴백 — WS 미연결 시 전사본 저장 + 버퍼 추가.
   * 저장한 전사는 공통 버퍼로 보내 구조화 실행 여부를 결정한다.
   */
  @Post(':sessionId/transcript')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: '전사본 추가 (REST 폴백)',
    description: 'WS 미연결 시 전사본을 저장하고 Redis 버퍼에 추가합니다.',
  })
  @ApiParam({ name: 'sessionId', type: 'string', format: 'uuid' })
  @ApiBody({ type: AddTranscriptRestDto })
  @ApiResponse({ status: 200, description: '{ success: true }' })
  async addTranscript(
    @Param('sessionId', ParseUUIDPipe) sessionId: string,
    @Body() body: AddTranscriptRestDto,
    @CurrentUser('id') userId: string,
  ): Promise<{ success: boolean }> {
    return this.termination.withTranscript(sessionId, () => this.saveIncomingTranscript(sessionId, body, userId));
  }

  private async saveIncomingTranscript(
    sessionId: string,
    body: AddTranscriptRestDto,
    userId: string,
  ): Promise<{ success: boolean }> {
    const session = await this.meetingDiagrams.requireSessionAccess(sessionId, userId);
    // 1. DB에 전사본 저장 (실패 시 예외 전파 — 세션 없음/권한 없음 등)
    const saved = await this.meetingService.addTranscript(sessionId, body);

    // 2. Redis 버퍼에 추가 + 구조화 트리거 확인 (Redis 장애 시 non-fatal)
    if (!session?.options?.agendaMode && body.text?.trim()) {
      try {
        await this.runStructuringIfNeeded(
          sessionId,
          userId,
          body.text,
          body.speakerColor ?? undefined,
          body.mindmapMode,
          saved?.id,
        );
      } catch (err) {
        // Redis 버퍼 실패는 non-fatal — 전사본은 이미 DB에 저장됨
        this.logger.error(
          `[${sessionId}] REST transcript buffer error (non-fatal): ${err instanceof Error ? err.message : String(err)}`,
        );
      }
    }

    return { success: true };
  }

  /**
   * POST /meeting/:sessionId/audio
   * Accept a raw audio chunk (multipart/form-data), transcribe it with the
   * self-hosted Whisper server, persist the result, and update the Redis buffer.
   *
   * Form fields:
   *   audio    — audio file (WAV, WebM, MP3, …)
   *   language — fallback BCP-47 code for older sessions without a stored language
   */
  @Post(':sessionId/audio')
  @HttpCode(HttpStatus.OK)
  @UseInterceptors(
    FileInterceptor('audio', {
      limits: {
        // Audio chunks for live transcription are typically short (<10 MB)
        fileSize: 10 * 1024 * 1024,
      },
    }),
  )
  @ApiOperation({
    summary: '오디오 청크 업로드 및 STT 변환',
    description:
      'multipart/form-data로 오디오 파일을 수신하고, Whisper 서버에서 전사한 뒤 ' +
      '전사 결과를 DB에 저장하고 Redis 버퍼에 추가합니다. ' +
      '버퍼가 구조화 임계치에 도달하면 로그를 남깁니다.',
  })
  @ApiConsumes('multipart/form-data')
  @ApiParam({ name: 'sessionId', type: 'string', format: 'uuid' })
  @ApiBody({
    schema: {
      type: 'object',
      required: ['audio'],
      properties: {
        audio: { type: 'string', format: 'binary', description: '오디오 파일' },
        language: { type: 'string', example: 'ko', description: '회의에 저장된 언어가 없을 때 사용하는 BCP-47 코드' },
      },
    },
  })
  @ApiResponse({
    status: 200,
    description: '오디오 청크 인입 결과 반환',
    schema: {
      type: 'object',
      properties: {
        jobId: { type: 'string' },
        status: { type: 'string', enum: ['queued', 'rejected', 'skipped'] },
        reason: { type: 'string' },
      },
    },
  })
  @ApiResponse({ status: 400, description: '오디오 파일 누락 또는 Whisper 서버 오류' })
  @ApiResponse({ status: 404, description: '세션을 찾을 수 없음' })
  async transcribeAudio(
    @Param('sessionId', ParseUUIDPipe) sessionId: string,
    @UploadedFile() audio: Express.Multer.File | undefined,
    @Body() body: Record<string, unknown> = {},
    @Body('language') language: string | undefined,
    @CurrentUser('id') userId: string,
    @CurrentUser('name') microphoneOwnerName?: string,
  ): Promise<{ jobId: string; status: 'queued' | 'rejected' | 'skipped'; reason?: string | undefined }> {
    const meta = parseAudioMeta(body);

    if (!audio?.buffer) {
      throw new BadRequestException('audio 파일이 필요합니다.');
    }
    const session = await this.meetingDiagrams.requireSessionAccess(sessionId, userId);
    if (session.status === MeetingStatus.ENDED) throw new ConflictException('Meeting has already ended');

    const emitBase = {
      sessionId,
      chunkSeq: meta.chunkSeq,
      clientCapturedAt: meta.clientCapturedAt,
      clientDurationMs: meta.clientDurationMs,
      mimeType: meta.mimeType ?? audio.mimetype,
      providerHint: meta.providerHint,
      chunkHash: meta.chunkHash,
      retransmit: meta.retransmit,
    };
    this.emitAudioStatus(sessionId, { ...emitBase, event: ServerEvents.MEETING_AUDIO_RECEIVED, provider: 'whisper-rest' });
    const requestedLanguage = typeof language === 'string' ? language.trim() : undefined;
    const lang = session.language?.trim() || requestedLanguage || 'ko';

    const result = await this.audioQueue.enqueue({
      sessionId,
      userId,
      language: lang,
      audioBuffer: audio.buffer,
      audioMimeType: audio.mimetype,
      meta: { ...meta, microphoneOwnerName },
    });

    this.logger.debug(
      `[stt][${sessionId}] chunk enqueued: jobId=${result.jobId} status=${result.status} reason=${result.reason ?? 'n/a'} bytes=${audio.buffer.byteLength}`,
    );

    return this.asIngestResult(result);
  }

  // ============================================================================
  // Meeting History (#104)
  // ============================================================================

  /**
   * GET /meeting/history/:canvasId?page=1&limit=20&status=ended
   * Paginated meeting history with host info and transcript counts.
   */
  @Get('history/:canvasId')
  @ApiOperation({ summary: '캔버스별 회의 히스토리 조회 (페이지네이션)' })
  @ApiParam({ name: 'canvasId', type: 'string', format: 'uuid' })
  @ApiResponse({ status: 200, description: '회의 히스토리를 반환합니다.' })
  async getMeetingHistory(
    @Param('canvasId', ParseUUIDPipe) canvasId: string,
    @Query() query: GetMeetingHistoryQueryDto,
    @CurrentUser('id') userId: string,
  ): Promise<unknown> {
    await this.meetingService.requireCanvasAccess(canvasId, userId, CanvasPermissionRole.VIEWER);
    return this.meetingService.getMeetingHistory(canvasId, {
      page: query.page,
      limit: query.limit,
      status: query.status as MeetingStatus | undefined,
    });
  }

  // ============================================================================
  // Structuring Events — #1046/#1053
  // ============================================================================

  /**
   * GET /meeting/:sessionId/structuring-events
   * Load all AI structuring run results for a session (chronological order).
   * Returns the history of committed results.
   *
   * Response: StructuringEventDto[]
   *   { id, sessionId, runIndex, result: StructuringResult, createdAt }
   */
  @Get(':sessionId/structuring-events')
  @ApiOperation({ summary: '미팅 AI 구조화 이벤트 목록 조회 (#1046)' })
  @ApiParam({ name: 'sessionId', type: 'string', format: 'uuid' })
  @ApiResponse({ status: 200, description: 'structuring run 결과 목록 (runIndex ASC)' })
  async listStructuringEvents(
    @Param('sessionId', ParseUUIDPipe) sessionId: string,
    @CurrentUser('id') userId: string,
  ): Promise<unknown> {
    await this.meetingDiagrams.requireSessionAccess(sessionId, userId, CanvasPermissionRole.VIEWER);
    return this.structuringEventService.listEvents(sessionId, userId);
  }

  /**
   * POST /meeting/:sessionId/structuring-events
   * Commit a supplied diagram result and its meeting event together.
   *
   * Body: { runIndex: number, result: StructuringResult }
   * Response: StructuringEventDto
   */
  @Post(':sessionId/structuring-events')
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({ summary: '미팅 AI 구조화 이벤트 저장 (#1053)' })
  @ApiParam({ name: 'sessionId', type: 'string', format: 'uuid' })
  @ApiResponse({ status: 201, description: '저장된 structuring event' })
  async createStructuringEvent(
    @Param('sessionId', ParseUUIDPipe) sessionId: string,
    @CurrentUser('id') userId: string,
    @Body() body: { runIndex: number; result: Record<string, unknown> },
  ): Promise<unknown> {
    return this.meetingDiagrams.submitResult(
      sessionId,
      userId,
      body.runIndex,
      body.result as unknown as import('./structuring/structuring-strategy.interface').StructuringResult,
    );
  }

  /**
   * GET /meeting/:sessionId/snapshot
   * Get the diagram snapshot captured when the meeting ended.
   */
  @Get(':sessionId/snapshot')
  @ApiOperation({ summary: '회의 다이어그램 스냅샷 조회' })
  @ApiParam({ name: 'sessionId', type: 'string', format: 'uuid' })
  @ApiResponse({ status: 200, description: '스냅샷 데이터 (nodes, edges) 또는 null' })
  async getDiagramSnapshot(
    @Param('sessionId', ParseUUIDPipe) sessionId: string,
    @CurrentUser('id') userId: string,
    @Res({ passthrough: true }) response?: Response,
  ): Promise<unknown | void> {
    await this.meetingDiagrams.requireSessionAccess(sessionId, userId, CanvasPermissionRole.VIEWER);
    const snapshot = await this.meetingService.getDiagramSnapshot(sessionId);
    if (response) {
      response.status(HttpStatus.OK).json(snapshot);
      return;
    }

    return snapshot;
  }

  /**
   * POST /meeting/:sessionId/snapshot
   * Manually save/overwrite a diagram snapshot for a meeting session.
   */
  @Post(':sessionId/snapshot')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: '회의 다이어그램 스냅샷 저장' })
  @ApiParam({ name: 'sessionId', type: 'string', format: 'uuid' })
  @ApiResponse({ status: 200, description: '스냅샷 저장 완료' })
  async saveDiagramSnapshot(
    @Param('sessionId', ParseUUIDPipe) sessionId: string,
    @Body() body: SaveDiagramSnapshotDto,
    @CurrentUser('id') userId: string,
  ): Promise<{ ok: boolean }> {
    await this.meetingService.getSessionAsHost(sessionId, userId);
    await this.meetingService.saveDiagramSnapshot(sessionId, {
      nodes: body.nodes as import('../../entities/canvas.entity').CanvasNode[],
      edges: body.edges as import('../../entities/canvas.entity').CanvasEdge[],
    });
    return { ok: true };
  }

  /**
   * GET /meeting/:sessionId/transcripts
   * Return all transcript segments for a session, ordered by startMs.
   */
  @Get(':sessionId/transcripts')
  @ApiOperation({ summary: '회의 전사본 목록 조회' })
  @ApiParam({ name: 'sessionId', type: 'string', format: 'uuid' })
  @ApiResponse({ status: 200, description: '전사본 목록 (startMs 오름차순)' })
  async getTranscripts(
    @Param('sessionId', ParseUUIDPipe) sessionId: string,
    @CurrentUser('id') userId: string,
  ): Promise<unknown> {
    await this.meetingDiagrams.requireSessionAccess(sessionId, userId, CanvasPermissionRole.VIEWER);
    return this.meetingService.getTranscripts(sessionId);
  }

  @Get(':sessionId/export/markdown')
  @ApiOperation({ summary: '회의록 Markdown export' })
  @ApiParam({ name: 'sessionId', type: 'string', format: 'uuid' })
  @ApiResponse({ status: 200, description: 'Markdown 회의록 파일 내용' })
  async exportMarkdown(
    @Param('sessionId', ParseUUIDPipe) sessionId: string,
    @CurrentUser('id') userId: string,
    @Res({ passthrough: true }) response: Response,
  ): Promise<string> {
    const result = await this.meetingService.exportMeetingMinutesMarkdown(sessionId, userId);
    response.setHeader('Content-Type', 'text/markdown; charset=utf-8');
    response.setHeader(
      'Content-Disposition',
      `attachment; filename="${result.filename}"; filename*=UTF-8''${encodeURIComponent(result.filename)}`,
    );
    return result.content;
  }

  // ============================================================================
  // Existing endpoints
  // ============================================================================

  /**
   * GET /meeting/search?q=검색어&canvasId=...&page=1&limit=20
   * Full-text search across transcripts owned by the current user.
   */
  @Get('search')
  @ApiOperation({ summary: '전사본 풀텍스트 검색' })
  @ApiResponse({ status: 200, description: '검색 결과를 반환합니다.' })
  async searchTranscripts(
    @CurrentUser('id') userId: string,
    @Query() query: SearchTranscriptsQueryDto,
  ): Promise<unknown> {
    if (!query.q?.trim()) {
      return { items: [], total: 0, page: 1, limit: 20 };
    }
    return this.meetingService.searchTranscripts(userId, query.q, {
      canvasId: query.canvasId,
      page: query.page,
      limit: query.limit,
    });
  }

  // ============================================================================
  // Recording (#186)
  // ============================================================================

  /**
   * POST /meeting/:sessionId/recording/upload-url
   * Return a presigned S3 PUT URL for direct browser upload.
   */
  @Post(':sessionId/recording/upload-url')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: '회의 녹음 업로드 URL 발급',
    description:
      'S3/MinIO에 직접 업로드할 수 있는 Presigned PUT URL을 발급합니다. ' +
      '발급 후에는 /meeting/:sessionId/recording/commit으로 커밋해야 합니다.',
  })
  @ApiBody({
    schema: {
      type: 'object',
      properties: {
        mimeType: {
          type: 'string',
          description: '권장 MIME 타입 (예: audio/webm)',
        },
      },
    },
  })
  @ApiResponse({ status: 200, description: 'uploadUrl, objectKey, expiresIn 반환' })
  @ApiResponse({ status: 400, description: '직접 업로드 미지원 환경 또는 잘못된 요청' })
  @ApiResponse({ status: 403, description: '세션 호스트만 접근 가능' })
  @ApiResponse({ status: 404, description: '세션 없음' })
  async requestRecordingUploadUrl(
    @Param('sessionId', ParseUUIDPipe) sessionId: string,
    @CurrentUser('id') userId: string,
    @Body() body: RecordingUploadUrlRequestDto,
  ): Promise<unknown> {
    return this.meetingService.getRecordingUploadUrl(sessionId, userId, body.mimeType);
  }

  /**
   * POST /meeting/:sessionId/recording
   * Upload the recording file for a meeting session (WebM/Opus, max 500 MB).
   * Only the session host may upload. Re-uploading overwrites the previous file.
   */
  @Post(':sessionId/recording')
  @HttpCode(HttpStatus.OK)
  @UseInterceptors(
    FileInterceptor('recording', {
      limits: { fileSize: 500 * 1024 * 1024 },
    }),
  )
  @ApiOperation({
    summary: '회의 녹음 파일 업로드',
    description:
      'multipart/form-data로 WebM/Ogg 녹음 파일을 수신하여 MinIO/S3에 저장합니다. ' +
      '최대 500 MB. 재업로드 시 기존 파일을 덮어씁니다.',
  })
  @ApiConsumes('multipart/form-data')
  @ApiParam({ name: 'sessionId', type: 'string', format: 'uuid' })
  @ApiBody({
    schema: {
      type: 'object',
      required: ['recording'],
      properties: {
        recording: {
          type: 'string',
          format: 'binary',
          description: '녹음 파일 (audio/webm, audio/ogg)',
        },
      },
    },
  })
  @ApiResponse({ status: 200, description: '업로드 완료 — 업데이트된 세션 반환' })
  @ApiResponse({ status: 400, description: '파일 누락 또는 지원하지 않는 형식' })
  @ApiResponse({ status: 403, description: '세션 호스트만 업로드 가능' })
  @ApiResponse({ status: 404, description: '세션 없음' })
  async uploadRecording(
    @Param('sessionId', ParseUUIDPipe) sessionId: string,
    @CurrentUser('id') userId: string,
    @UploadedFile() recording: Express.Multer.File | undefined,
  ): Promise<unknown> {
    if (!recording?.buffer) {
      throw new BadRequestException('recording 파일이 필요합니다.');
    }
    return this.meetingService.uploadRecording(sessionId, userId, recording);
  }

  /**
   * POST /meeting/:sessionId/recording/commit
   * Persist object key after successful direct upload.
   */
  @Post(':sessionId/recording/commit')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: '회의 녹음 업로드 커밋',
    description:
      '직접 업로드된 objectKey를 검증하고 recordingUrl에 반영합니다.',
  })
  @ApiBody({
    schema: {
      type: 'object',
      properties: {
        objectKey: {
          type: 'string',
          description: '직접 업로드 대상 객체 키 (예: meeting-recordings/{sessionId}.webm)',
        },
        mimeType: {
          type: 'string',
          description: '녹음 MIME 타입 (옵션)',
        },
        sizeBytes: {
          type: 'number',
          description: '녹음 파일 크기 (옵션, 바이트)',
        },
      },
    },
  })
  @ApiResponse({ status: 200, description: '커밋 완료 — 업데이트된 세션 반환' })
  @ApiResponse({ status: 400, description: '잘못된 objectKey 또는 형식' })
  @ApiResponse({ status: 403, description: '세션 호스트만 접근 가능' })
  @ApiResponse({ status: 404, description: '세션 없음' })
  @ApiResponse({ status: 409, description: 'S3 업로드 완료 전/미발견' })
  async commitRecordingUpload(
    @Param('sessionId', ParseUUIDPipe) sessionId: string,
    @CurrentUser('id') userId: string,
    @Body() body: CommitRecordingUploadRequestDto,
  ): Promise<unknown> {
    return this.meetingService.commitRecordingUpload(sessionId, userId, body);
  }

  /**
   * GET /meeting/:sessionId/recording
   * Get a 1-hour presigned download URL for the session recording.
   * Only the session host may access.
   */
  @Get(':sessionId/recording')
  @ApiOperation({
    summary: '회의 녹음 다운로드 URL 조회',
    description: '녹음 파일의 1시간 유효 Presigned URL을 반환합니다.',
  })
  @ApiParam({ name: 'sessionId', type: 'string', format: 'uuid' })
  @ApiResponse({
    status: 200,
    description: '{ url: string; expiresIn: number }',
    schema: {
      type: 'object',
      properties: {
        url: { type: 'string', description: 'Presigned download URL' },
        expiresIn: { type: 'number', description: '유효 시간 (초)' },
      },
    },
  })
  @ApiResponse({ status: 403, description: '세션 호스트만 접근 가능' })
  @ApiResponse({ status: 404, description: '녹음 없음 또는 세션 없음' })
  async getRecordingUrl(
    @Param('sessionId', ParseUUIDPipe) sessionId: string,
    @CurrentUser('id') userId: string,
  ): Promise<unknown> {
    return this.meetingService.getRecordingUrl(sessionId, userId);
  }

  /**
   * DELETE /meeting/:sessionId/recording
   * Delete the recording from storage.
   * Only the session host may delete.
   */
  @Delete(':sessionId/recording')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: '회의 녹음 삭제' })
  @ApiParam({ name: 'sessionId', type: 'string', format: 'uuid' })
  @ApiResponse({ status: 204, description: '삭제 완료' })
  @ApiResponse({ status: 403, description: '세션 호스트만 삭제 가능' })
  @ApiResponse({ status: 404, description: '녹음 없음 또는 세션 없음' })
  async deleteRecording(
    @Param('sessionId', ParseUUIDPipe) sessionId: string,
    @CurrentUser('id') userId: string,
  ): Promise<void> {
    await this.meetingService.deleteRecording(sessionId, userId);
  }

  /**
   * GET /meeting/:sessionId
   * Retrieve the current state of a meeting session.
   */
  @Get(':sessionId')
  @ApiOperation({ summary: '회의 세션 상태 조회' })
  @ApiParam({ name: 'sessionId', type: 'string', format: 'uuid' })
  @ApiResponse({ status: 200, description: '세션 정보를 반환합니다.' })
  @ApiResponse({ status: 404, description: '세션을 찾을 수 없습니다.' })
  async getSession(
    @Param('sessionId', ParseUUIDPipe) sessionId: string,
    @CurrentUser('id') userId: string,
  ): Promise<unknown> {
    return this.meetingService.getSessionAsHost(sessionId, userId, CanvasPermissionRole.VIEWER);
  }

  /**
   * GET /meeting/canvas/:canvasId
   * Retrieve all meeting sessions for a canvas (newest first).
   */
  @Get('canvas/:canvasId')
  @ApiOperation({ summary: '캔버스의 회의 목록 조회' })
  @ApiParam({ name: 'canvasId', type: 'string', format: 'uuid' })
  @ApiResponse({ status: 200, description: '회의 세션 목록을 반환합니다.' })
  async getSessionsByCanvas(
    @Param('canvasId', ParseUUIDPipe) canvasId: string,
    @CurrentUser('id') userId: string,
  ): Promise<unknown> {
    await this.meetingService.requireCanvasAccess(canvasId, userId, CanvasPermissionRole.VIEWER);
    const sessions = await this.meetingService.getSessionsByCanvas(canvasId);
    return sessions.map(session => session.recordingUrl && session.hostUserId !== userId
      ? { ...session, recordingUrl: null }
      : session);
  }

  // =========================================================================
  // #952: Relation Extraction
  // =========================================================================

  /**
   * POST /meeting/:sessionId/extract-relations
   * Extract entities and relationships from meeting transcript using AI.
   * Returns suggested nodes and edges for canvas placement.
   */
  @Post(':sessionId/extract-relations')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: '회의 관계 추출',
    description:
      'AI로 회의 트랜스크립트에서 엔티티 간 관계를 추출하고 캔버스 노드/엣지 구조를 제안합니다.',
  })
  @ApiParam({ name: 'sessionId', type: 'string', format: 'uuid' })
  @ApiResponse({ status: 200, description: '추출된 엔티티와 관계 + 캔버스 노드/엣지 제안' })
  @ApiResponse({ status: 400, description: '트랜스크립트가 없거나 AI 미설정' })
  @ApiResponse({ status: 404, description: '세션을 찾을 수 없습니다.' })
  async extractRelations(
    @CurrentUser('id') userId: string,
    @Param('sessionId', ParseUUIDPipe) sessionId: string,
  ): Promise<unknown> {
    return this.meetingService.extractRelations(sessionId, userId);
  }

  // =========================================================================
  // Meeting Templates (#105)
  // =========================================================================

  @Post('templates')
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({ summary: 'Create a meeting template' })
  async createTemplate(
    @CurrentUser('id') userId: string,
    @Body() dto: CreateMeetingTemplateDto,
  ): Promise<unknown> {
    await this.meetingService.requireCanvasAccess(dto.canvasId, userId, CanvasPermissionRole.EDITOR);
    return this.meetingTemplateService.create(userId, dto);
  }

  @Get('templates/canvas/:canvasId')
  @ApiOperation({ summary: 'List meeting templates for a canvas' })
  async getTemplates(
    @Param('canvasId', ParseUUIDPipe) canvasId: string,
    @CurrentUser('id') userId: string,
  ): Promise<unknown> {
    await this.meetingService.requireCanvasAccess(canvasId, userId, CanvasPermissionRole.VIEWER);
    return this.meetingTemplateService.getByCanvas(canvasId);
  }

  @Get('templates/:templateId/start')
  @ApiOperation({ summary: 'Build starting state from template (with carryover)' })
  async getTemplateStartingState(
    @CurrentUser('id') userId: string,
    @Param('templateId', ParseUUIDPipe) templateId: string,
  ): Promise<unknown> {
    const template = await this.meetingTemplateService.getById(templateId, userId);
    await this.meetingService.requireCanvasAccess(template.canvasId, userId, CanvasPermissionRole.VIEWER);
    return this.meetingTemplateService.buildStartingState(templateId, userId);
  }

  @Post('templates/:templateId/link/:sessionId')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Link a session to template for next carryover' })
  async linkTemplateSession(
    @Param('templateId', ParseUUIDPipe) templateId: string,
    @Param('sessionId', ParseUUIDPipe) sessionId: string,
    @CurrentUser('id') userId: string,
  ): Promise<{ success: boolean }> {
    const template = await this.meetingTemplateService.getById(templateId, userId);
    const session = await this.meetingService.getSessionAsHost(sessionId, userId);
    if (template.canvasId !== session.canvasId) {
      throw new ForbiddenException('The meeting and template must belong to the same canvas');
    }
    await this.meetingTemplateService.linkSession(templateId, sessionId);
    return { success: true };
  }

  // =========================================================================
  // Private helpers
  // =========================================================================

  /**
   * POST /meeting/:sessionId/transcript-batch
   *
   * Batch transcript replay endpoint (#1175) — designed for replaying historical
   * sessions (e.g. 098d2cba) to measure structuring quality improvement (#1141).
   *
   * For each item in `transcripts[]`:
   *   1. addTranscript()           — persist to DB (dedup by text+startMs)
   *   2. runStructuringIfNeeded()  — buffer text and fire the pipeline when ready
   *
   * Response: { added, structuringRounds, durationMs }
   *   - added           — number of transcripts persisted without error
   *   - structuringRounds — number of times the structuring pipeline was triggered
   *   - durationMs      — total wall-clock time for the batch
   *
   * Rate limited: 20 batch requests per minute per user (overrides class-level @SkipThrottle).
   */
  @Post(':sessionId/transcript-batch')
  @HttpCode(HttpStatus.OK)
  @Throttle({ global: { limit: 20, ttl: 60_000 } })
  @ApiOperation({
    summary: '전사문 배치 replay',
    description:
      '과거 세션 전사문을 배치로 replay하여 구조화 품질을 측정합니다 (#1175). ' +
      '각 항목을 저장하고 버퍼에 추가한 뒤 구조화 조건을 확인합니다.',
  })
  @ApiParam({ name: 'sessionId', type: 'string', format: 'uuid' })
  @ApiBody({ type: TranscriptBatchReplayDto })
  @ApiResponse({
    status: 200,
    description: '{ added: number, structuringRounds: number, durationMs: number }',
  })
  async batchReplayTranscripts(
    @Param('sessionId', ParseUUIDPipe) sessionId: string,
    @Body() body: TranscriptBatchReplayDto,
    @CurrentUser('id') userId: string,
  ): Promise<{ added: number; structuringRounds: number; durationMs: number }> {
    return this.termination.withTranscript(sessionId, () => this.saveTranscriptBatch(sessionId, body, userId));
  }

  private async saveTranscriptBatch(
    sessionId: string,
    body: TranscriptBatchReplayDto,
    userId: string,
  ): Promise<{ added: number; structuringRounds: number; durationMs: number }> {
    const startAt = Date.now();

    // Validate session ownership — throws NotFoundException / ForbiddenException on failure
    const session = await this.meetingService.getSessionAsHost(sessionId, userId);

    let added = 0;
    let structuringRounds = 0;

    for (const item of body.transcripts) {
      let transcriptId: string | undefined;
      // 1. Persist to DB (dedup by text+startMs inside addTranscript)
      try {
        const saved = await this.meetingService.addTranscript(sessionId, item);
        transcriptId = saved?.id;
        added++;
      } catch (err) {
        // Re-throw fatal errors (session gone / ENDED mid-batch)
        if (
          err instanceof Error &&
          (err.constructor.name === 'NotFoundException' ||
            err.constructor.name === 'ForbiddenException' ||
            err.constructor.name === 'BadRequestException' ||
            err instanceof ConflictException)
        ) {
          throw err;
        }
        this.logger.warn(
          `[${sessionId}] batch: skipped transcript startMs=${item.startMs}: ` +
            `${err instanceof Error ? err.message : String(err)}`,
        );
        continue;
      }

      // 2. Buffer + structuring threshold check (non-fatal)
      if (!session?.options?.agendaMode && item.text?.trim()) {
        try {
          const triggered = await this.runStructuringIfNeeded(sessionId, userId, item.text, undefined, undefined, transcriptId);
          if (triggered) structuringRounds++;
        } catch (err) {
          this.logger.error(
            `[${sessionId}] batch: buffer/structuring error (non-fatal): ` +
              `${err instanceof Error ? err.message : String(err)}`,
          );
        }
      }
    }

    return { added, structuringRounds, durationMs: Date.now() - startAt };
  }

  /**
   * Buffer a saved transcript and schedule structuring when it is ready.
   */
  private async runStructuringIfNeeded(
    sessionId: string,
    userId: string,
    text: string,
    color?: string,
    mindmapMode?: boolean,
    transcriptId?: string,
  ): Promise<boolean> {
    const ready = await this.transcriptBufferService.bufferForStructuring(sessionId, text, mindmapMode, transcriptId);
    if (!ready) return false;

    this.logger.log(`[${sessionId}] structuring threshold reached — running pipeline`);
    void this.meetingDiagrams
      .run(sessionId, userId, color, ready.mindmapMode)
      .catch(err => this.logger.error(`[${sessionId}] structuring pipeline error: ${err}`));

    return true;
  }
}
