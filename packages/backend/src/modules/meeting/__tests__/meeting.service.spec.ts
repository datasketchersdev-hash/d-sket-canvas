/**
 * MeetingService Unit Tests — MEETING-SVC-001
 *
 * 세션 라이프사이클: start / pause / resume / end
 * 트랜스크립트: addTranscript, getTranscripts
 * AI 요약: generateAndStoreSummary, parseSummary
 * 쿼리: getSession, getSessionsByCanvas
 * 권한: host-only 체크
 * BYOK: 크레딧 면제
 *
 * P1-A: AnthropicStructuringProvider mock으로 교체 (@anthropic-ai/sdk 직접 mock 제거)
 */

import { Test, TestingModule } from '@nestjs/testing';
import {
  NotFoundException,
  BadRequestException,
  ForbiddenException,
  InternalServerErrorException,
  ConflictException,
} from '@nestjs/common';
import { getRepositoryToken } from '@nestjs/typeorm';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { DataSource, IsNull, type FindOptionsWhere } from 'typeorm';
import { MEETING_TRANSCRIPT_PERSISTED, MeetingService } from '../meeting.service';
import { MeetingSession, MeetingStatus } from '../../../entities/meeting-session.entity';
import { MeetingTranscript } from '../../../entities/meeting-transcript.entity';
import { Canvas } from '../../../entities/canvas.entity';
import { CreditService } from '../../credit/credit.service';
import { StorageService } from '../../../common/storage/storage.service';
import { AnthropicStructuringProvider } from '../structuring/anthropic-structuring.provider';
import { PermissionService } from '../../permission/permission.service';
import { CanvasPermissionRole } from '../../../entities/canvas-permission.entity';
import {
  MEETING_SESSION_REPOSITORY,
  MEETING_TRANSCRIPT_REPOSITORY,
  MEETING_CANVAS_REPOSITORY,
} from '../repositories';

describe('MeetingService', () => {
  let service: MeetingService;

  const USER_ID = 'user-host-001';
  const CANVAS_ID = 'canvas-001';
  const SESSION_ID = 'session-001';

  const baseSession = (overrides: Partial<MeetingSession> = {}): MeetingSession =>
    ({
      id: SESSION_ID,
      canvasId: CANVAS_ID,
      hostUserId: USER_ID,
      title: 'Sprint Planning',
      status: MeetingStatus.ACTIVE,
      language: 'ko',
      options: { transcriptEnabled: true, summaryEnabled: true },
      startedAt: new Date(Date.now() - 60_000), // 1 min ago
      endedAt: null,
      totalDurationSeconds: 0,
      creditsUsed: 5,
      summary: null,
      recordingUrl: null,
      createdAt: new Date(),
      updatedAt: new Date(),
      ...overrides,
    }) as MeetingSession;

  // createQueryBuilder 체인 mock (cleanupStaleSessions 에서 사용)
  const mockQbExecute = jest.fn(async () => ({ affected: 0 }));
  const mockQb = {
    update: jest.fn().mockReturnThis(),
    set: jest.fn().mockReturnThis(),
    where: jest.fn().mockReturnThis(),
    andWhere: jest.fn().mockReturnThis(),
    execute: mockQbExecute,
  };

  const mockManagerQuery = jest.fn();
  const mockAgendaEvents = { emit: jest.fn() };
  const mockTransactionCommitted = jest.fn();
  const createTxSessionQb = () => ({
    where: jest.fn().mockReturnThis(),
    andWhere: jest.fn().mockReturnThis(),
    setLock: jest.fn().mockReturnThis(),
    addSelect: jest.fn().mockReturnThis(),
    getOne: jest.fn().mockImplementation(() => mockSessionRepo.findOne()),
  });

  const mockSessionRepo = {
    create: jest.fn((data: any) => ({ id: SESSION_ID, ...data })),
    save: jest.fn(async (entity: any) => ({ id: SESSION_ID, createdAt: new Date(), ...entity })),
    findOne: jest.fn(),
    find: jest.fn(),
    findAll: jest.fn(),
    update: jest.fn(async (_criteria: string | FindOptionsWhere<MeetingSession>, _change: Partial<MeetingSession>) => ({ affected: 1 })),
    createQueryBuilder: jest.fn(() => mockQb),
    cleanupStaleSessions: jest.fn(async () => 0),
    getMeetingHistoryPage: jest.fn(),
  };

  const mockTranscriptRepo = {
    create: jest.fn((data: any) => ({ id: 'transcript-001', createdAt: new Date(), ...data })),
    save: jest.fn(async (entity: any) => entity),
    build: jest.fn((data: any) => ({ id: 'transcript-001', createdAt: new Date(), ...data })),
    find: jest.fn(),
    findAll: jest.fn(),
    findOne: jest.fn().mockResolvedValue(null), // no duplicate by default
    searchTranscripts: jest.fn(),
  };

  const mockCanvasRepo = {
    findOne: jest.fn(),
    findCanvasNodes: jest.fn(),
  };

  const mockCreditService = {
    deductCredits: jest.fn(async () => undefined),
  };
  const checkCanvasPermission = jest.fn();

  const mockStorageService = {
    uploadBuffer: jest.fn(async () => ({
      key: 'meeting-recordings/session-001.webm',
      size: 100,
      mimeType: 'audio/webm',
      filename: 'session-001.webm',
      uploadedAt: new Date(),
      url: 'http://localhost/test',
    })),
    getSignedUrl: jest.fn(async () => 'http://localhost/signed-url'),
    deleteFile: jest.fn(async () => true),
  };

  // P1-A: AnthropicStructuringProvider mock
  const mockGenerateText = jest.fn();
  const mockStructuringProvider = {
    generateText: mockGenerateText,
    getModelName: jest.fn(() => 'claude-haiku-4-5-20251001'),
  };

  beforeEach(async () => {
    jest.clearAllMocks();
    checkCanvasPermission.mockResolvedValue(true);

    // Default: session found
    mockSessionRepo.findOne.mockReset().mockResolvedValue(baseSession());
    mockSessionRepo.findAll.mockResolvedValue([baseSession()]);
    mockTranscriptRepo.findAll.mockResolvedValue([]);
    mockTranscriptRepo.findOne.mockReset().mockResolvedValue(null);

    const mockDataSource = {
      transaction: jest.fn().mockImplementation(async (cb: (manager: any) => Promise<any>) => {
        const manager = {
          query: mockManagerQuery,
          getRepository: jest.fn((entity: unknown) => {
            if (entity === MeetingSession) {
              return {
                create: mockSessionRepo.create,
                save: mockSessionRepo.save,
                createQueryBuilder: jest.fn().mockReturnValue(createTxSessionQb()),
                update: mockSessionRepo.update,
              };
            }
            if (entity === MeetingTranscript) {
              return {
                findOne: mockTranscriptRepo.findOne,
                save: mockTranscriptRepo.save,
                createQueryBuilder: jest.fn().mockReturnValue(createTxSessionQb()),
              };
            }
            if (entity === Canvas) {
              return { findOne: mockCanvasRepo.findOne };
            }

            return {
              create: mockSessionRepo.create,
              save: mockSessionRepo.save,
              findOne: mockSessionRepo.findOne,
              createQueryBuilder: jest.fn().mockReturnValue(createTxSessionQb()),
              update: mockSessionRepo.update,
            };
          }),
          save: jest.fn((...args: any[]) => {
            const entity = args.length === 2 ? args[1] : args[0];
            return mockSessionRepo.save(entity);
          }),
        };

        const result = await cb(manager);
        mockTransactionCommitted();
        return result;
      }),
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        MeetingService,
        { provide: MEETING_SESSION_REPOSITORY, useValue: mockSessionRepo },
        { provide: MEETING_TRANSCRIPT_REPOSITORY, useValue: mockTranscriptRepo },
        { provide: MEETING_CANVAS_REPOSITORY, useValue: mockCanvasRepo },
        { provide: getRepositoryToken(MeetingSession), useValue: mockSessionRepo },
        { provide: getRepositoryToken(MeetingTranscript), useValue: mockTranscriptRepo },
        { provide: getRepositoryToken(Canvas), useValue: mockCanvasRepo },
        { provide: DataSource, useValue: mockDataSource },
        { provide: EventEmitter2, useValue: mockAgendaEvents },
        { provide: CreditService, useValue: mockCreditService },
        { provide: StorageService, useValue: mockStorageService },
        { provide: PermissionService, useValue: { checkCanvasPermission } },
        {
          provide: AnthropicStructuringProvider,
          useValue: mockStructuringProvider,
        },
      ],
    }).compile();

    service = module.get<MeetingService>(MeetingService);
  });

  // ==========================================================================
  // startSession
  // ==========================================================================

  describe('startSession', () => {
    beforeEach(() => {
      // startSession 시 중복 체크 → null (진행 중인 세션 없음)
      mockSessionRepo.findOne.mockResolvedValue(null);
      mockSessionRepo.findAll.mockResolvedValue([]);
      // cleanupStaleSessions 기본: affected=0
      mockQbExecute.mockResolvedValue({ affected: 0 });
    });

    it('should create an ACTIVE session with default options', async () => {
      const result = await service.startSession(USER_ID, CANVAS_ID, 'Sprint Planning');

      expect(mockSessionRepo.create).toHaveBeenCalledWith(
        expect.objectContaining({
          canvasId: CANVAS_ID,
          hostUserId: USER_ID,
          title: 'Sprint Planning',
          status: MeetingStatus.ACTIVE,
          language: 'ko',
          options: { transcriptEnabled: true, summaryEnabled: true, mindmapMode: false },
          creditsUsed: 5,
        }),
      );
      expect(mockSessionRepo.save).toHaveBeenCalled();
      expect(checkCanvasPermission).toHaveBeenCalledWith(USER_ID, CANVAS_ID, CanvasPermissionRole.EDITOR);
      expect(result).toBeDefined();
    });

    it.each(['shared-viewer', 'unrelated-user'])('checks edit rights before starting a meeting for %s', async actor => {
      checkCanvasPermission.mockResolvedValue(false);

      await expect(service.startSession(actor, CANVAS_ID, 'Sprint Planning')).rejects.toThrow(ForbiddenException);

      expect(checkCanvasPermission).toHaveBeenCalledWith(actor, CANVAS_ID, CanvasPermissionRole.EDITOR);
      expect(mockSessionRepo.cleanupStaleSessions).not.toHaveBeenCalled();
      expect(mockSessionRepo.create).not.toHaveBeenCalled();
      expect(mockCreditService.deductCredits).not.toHaveBeenCalled();
    });

    it('should deduct session start credits on success', async () => {
      await service.startSession(USER_ID, CANVAS_ID, 'Sprint Planning');

      expect(mockCreditService.deductCredits).toHaveBeenCalledWith(
        USER_ID,
        5, // MEETING_CREDIT_CONFIG.sessionStart
        'Meeting session start',
        expect.objectContaining({ canvasId: CANVAS_ID, source: 'meeting_session_start' }),
      );
    });

    it('should use custom language and options when provided', async () => {
      await service.startSession(USER_ID, CANVAS_ID, 'Test', 'en', {
        transcriptEnabled: false,
        summaryEnabled: false,
      });

      expect(mockSessionRepo.create).toHaveBeenCalledWith(
        expect.objectContaining({
          language: 'en',
          options: { transcriptEnabled: false, summaryEnabled: false, mindmapMode: false },
        }),
      );
    });

    it('should acquire advisory lock during startup race handling', async () => {
      await service.startSession(USER_ID, CANVAS_ID, 'Sprint Planning');

      expect(mockManagerQuery).toHaveBeenCalledWith(
        'SELECT pg_advisory_xact_lock(hashtext($1))',
        [`meeting:start:${CANVAS_ID}`],
      );
    });

    it('should throw BadRequestException when an ACTIVE session already exists for the canvas', async () => {
      // 중복 세션이 있는 경우
      mockSessionRepo.findOne.mockResolvedValue(baseSession({ status: MeetingStatus.ACTIVE }));

      await expect(service.startSession(USER_ID, CANVAS_ID, 'Duplicate')).rejects.toThrow(
        BadRequestException,
      );
      expect(mockSessionRepo.save).not.toHaveBeenCalled();
    });

    it('should throw BadRequestException when a PAUSED session already exists for the canvas', async () => {
      mockSessionRepo.findOne.mockResolvedValue(baseSession({ status: MeetingStatus.PAUSED }));

      await expect(service.startSession(USER_ID, CANVAS_ID, 'Duplicate')).rejects.toThrow(
        BadRequestException,
      );
    });

    it('should still succeed even if credit deduction fails (non-fatal)', async () => {
      mockCreditService.deductCredits.mockRejectedValueOnce(new Error('Insufficient credits'));

      const result = await service.startSession(USER_ID, CANVAS_ID, 'Sprint Planning');

      expect(result).toBeDefined();
      expect(result.status).toBe(MeetingStatus.ACTIVE);
      expect(mockSessionRepo.update).toHaveBeenCalledWith(result.id, { creditsUsed: 0 });
      expect(result.creditsUsed).toBe(0);
    });
  });

  // ==========================================================================
  // pauseSession
  // ==========================================================================

  describe('pauseSession', () => {
    it('should pause an active session and accumulate duration', async () => {
      await service.pauseSession(SESSION_ID, USER_ID);

      expect(mockSessionRepo.update).toHaveBeenCalledWith(
        { id: SESSION_ID, status: MeetingStatus.ACTIVE, closingToken: IsNull() },
        expect.objectContaining({
          status: MeetingStatus.PAUSED,
          totalDurationSeconds: expect.any(Number),
          startedAt: null,
        }),
      );
      expect(mockManagerQuery).toHaveBeenCalledWith(
        'SELECT pg_advisory_xact_lock(hashtext($1))',
        [`meeting:pause:${SESSION_ID}`],
      );
    });

    it('should throw BadRequestException when session is not active', async () => {
      mockSessionRepo.findOne.mockResolvedValue(baseSession({ status: MeetingStatus.PAUSED }));

      await expect(service.pauseSession(SESSION_ID, USER_ID)).rejects.toThrow(BadRequestException);
    });

    it('should throw ForbiddenException when not the host', async () => {
      await expect(service.pauseSession(SESSION_ID, 'other-user')).rejects.toThrow(
        ForbiddenException,
      );
    });

    it('should throw NotFoundException when session does not exist', async () => {
      mockSessionRepo.findOne.mockResolvedValue(null);

      await expect(service.pauseSession('nonexistent', USER_ID)).rejects.toThrow(NotFoundException);
    });
  });

  // ==========================================================================
  // resumeSession
  // ==========================================================================

  describe('resumeSession', () => {
    it('should resume a paused session', async () => {
      mockSessionRepo.findOne.mockResolvedValue(baseSession({ status: MeetingStatus.PAUSED }));

      await service.resumeSession(SESSION_ID, USER_ID);

      expect(mockSessionRepo.update).toHaveBeenCalledWith(
        { id: SESSION_ID, status: MeetingStatus.PAUSED, closingToken: IsNull() },
        expect.objectContaining({
          status: MeetingStatus.ACTIVE,
          startedAt: expect.any(Date),
        }),
      );
      expect(mockManagerQuery).toHaveBeenCalledWith(
        'SELECT pg_advisory_xact_lock(hashtext($1))',
        [`meeting:resume:${SESSION_ID}`],
      );
    });

    it('should throw BadRequestException when session is not paused', async () => {
      // Active session
      await expect(service.resumeSession(SESSION_ID, USER_ID)).rejects.toThrow(BadRequestException);
    });

    it('should throw ForbiddenException when not the host', async () => {
      mockSessionRepo.findOne.mockResolvedValue(baseSession({ status: MeetingStatus.PAUSED }));
      await expect(service.resumeSession(SESSION_ID, 'other-user')).rejects.toThrow(
        ForbiddenException,
      );
    });
  });

  // ==========================================================================
  // endSession
  // ==========================================================================

  it.each([
    ['pauseSession', MeetingStatus.ACTIVE],
    ['resumeSession', MeetingStatus.PAUSED],
  ] as const)('%s detects when the meeting closed after the initial read', async (method, status) => {
    mockSessionRepo.findOne.mockResolvedValueOnce(baseSession({ status }));
    // The conditional UPDATE finds no row after a concurrent close changes the status or claims the token.
    mockSessionRepo.update.mockResolvedValueOnce({ affected: 0 });

    await expect(service[method](SESSION_ID, USER_ID)).rejects.toThrow(ConflictException);
    expect(mockSessionRepo.update).toHaveBeenCalledWith(
      { id: SESSION_ID, status, closingToken: IsNull() },
      expect.any(Object),
    );
  });

  describe('endSession', () => {
    it('should end an active session', async () => {
      // After update, findOne returns the ended session
      mockSessionRepo.findOne
        .mockResolvedValueOnce(baseSession()) // first call: assertHost
        .mockResolvedValueOnce(baseSession()) // transaction
        .mockResolvedValueOnce(baseSession({ status: MeetingStatus.ENDED, endedAt: new Date() }));

      const result = await service.endSession(SESSION_ID, USER_ID);

      expect(mockSessionRepo.update).toHaveBeenCalledWith(
        SESSION_ID,
        expect.objectContaining({
          status: MeetingStatus.ENDED,
          endedAt: expect.any(Date),
        }),
      );
      expect(mockManagerQuery).toHaveBeenCalledWith(
        'SELECT pg_advisory_xact_lock(hashtext($1))',
        [`meeting:end:${SESSION_ID}`],
      );
      expect(result.status).toBe(MeetingStatus.ENDED);
    });

    it('rejects a stale finalizer and leaves the meeting open', async () => {
      mockSessionRepo.findOne.mockResolvedValueOnce(baseSession()).mockResolvedValueOnce(null);

      await expect(service.endSession(SESSION_ID, USER_ID, undefined, undefined, 'stale-token'))
        .rejects.toThrow('Meeting close ownership changed');
      expect(mockSessionRepo.update).not.toHaveBeenCalled();
    });

    it('captures the newest Canvas for agenda history while a late graph transaction is finishing', async () => {
      const active = baseSession({ options: { transcriptEnabled: true, summaryEnabled: false, agendaMode: true } });
      mockSessionRepo.findOne
        .mockResolvedValueOnce(active)
        .mockResolvedValueOnce(active)
        .mockResolvedValue(baseSession({ options: active.options, status: MeetingStatus.ENDED }));
      let canvas: Pick<Canvas, 'nodes' | 'edges'> = { nodes: [], edges: [] };
      const committedGraph: Pick<Canvas, 'nodes' | 'edges'> = {
        nodes: [{ id: 'late-agenda', type: 'text', x: 0, y: 0, width: 200, height: 80, text: '최종 안건' }],
        edges: [],
      };
      let readOrLockStarted!: () => void;
      const readOrLock = new Promise<void>(resolve => { readOrLockStarted = resolve; });
      let releaseCanvas!: () => void;
      const projectionLock = new Promise<void>(resolve => { releaseCanvas = resolve; });
      mockCanvasRepo.findCanvasNodes.mockImplementation(async () => {
        const staleRead = canvas;
        readOrLockStarted();
        await projectionLock;
        return staleRead;
      });
      mockCanvasRepo.findOne.mockImplementation(async () => canvas);
      mockManagerQuery.mockImplementation(async (sql: string) => {
        if (sql.includes('FOR UPDATE')) {
          readOrLockStarted();
          await projectionLock;
        }
        return [{ id: CANVAS_ID }];
      });

      try {
        const ending = service.endSession(SESSION_ID, USER_ID);
        await readOrLock;
        canvas = committedGraph;
        await mockSessionRepo.update(SESSION_ID, { diagramSnapshot: committedGraph });
        releaseCanvas();
        await ending;

        expect(mockSessionRepo.update).toHaveBeenLastCalledWith(SESSION_ID, { diagramSnapshot: committedGraph });
        expect(mockCanvasRepo.findCanvasNodes).not.toHaveBeenCalled();
        expect(mockManagerQuery).toHaveBeenNthCalledWith(2, expect.stringContaining('FOR UPDATE'), [CANVAS_ID]);
        expect(mockManagerQuery.mock.invocationCallOrder[1]).toBeLessThan(mockCanvasRepo.findOne.mock.invocationCallOrder[0]!);
      } finally {
        releaseCanvas();
        mockCanvasRepo.findCanvasNodes.mockReset();
        mockCanvasRepo.findOne.mockReset();
        mockManagerQuery.mockReset();
      }
    });

    it('should throw BadRequestException when session is already ended', async () => {
      mockSessionRepo.findOne.mockResolvedValue(baseSession({ status: MeetingStatus.ENDED }));

      await expect(service.endSession(SESSION_ID, USER_ID)).rejects.toThrow(BadRequestException);
    });

    it('should throw ForbiddenException when not the host', async () => {
      await expect(service.endSession(SESSION_ID, 'other-user')).rejects.toThrow(
        ForbiddenException,
      );
    });

    it('should trigger AI summary generation when summaryEnabled', async () => {
      const summaryJson = JSON.stringify({
        decisions: ['Use React for frontend'],
        nextActions: ['Set up CI pipeline'],
        openIssues: ['Budget unclear'],
      });
      mockGenerateText.mockResolvedValue(summaryJson);
      mockTranscriptRepo.findAll.mockResolvedValue([
        { speakerName: 'Alice', text: 'We should use React', startMs: 0 },
      ]);

      const onSummary = jest.fn();
      mockSessionRepo.findOne
        .mockResolvedValueOnce(baseSession()) // assertHost
        .mockResolvedValueOnce(baseSession()) // transaction
        .mockResolvedValueOnce(baseSession({ status: MeetingStatus.ENDED })) // return
        .mockResolvedValueOnce(baseSession({ language: 'ko' })); // findOne in generateAndStoreSummary

      await service.endSession(SESSION_ID, USER_ID, onSummary);

      // Wait for fire-and-forget promise
      await new Promise(r => setTimeout(r, 100));

      expect(mockGenerateText).toHaveBeenCalled();
      expect(mockSessionRepo.update).toHaveBeenCalledWith(
        SESSION_ID,
        expect.objectContaining({
          summary: expect.objectContaining({
            decisions: ['Use React for frontend'],
          }),
        }),
      );
    });

    it('should skip credit deduction for BYOK summary', async () => {
      mockGenerateText.mockResolvedValue('{"decisions":[],"nextActions":[],"openIssues":[]}');
      mockTranscriptRepo.findAll.mockResolvedValue([{ text: 'hello', startMs: 0 }]);

      mockSessionRepo.findOne
        .mockResolvedValueOnce(baseSession())
        .mockResolvedValueOnce(baseSession())
        .mockResolvedValueOnce(baseSession({ status: MeetingStatus.ENDED }))
        .mockResolvedValueOnce(baseSession({ language: 'ko' }));

      await service.endSession(SESSION_ID, USER_ID, undefined, 'byok-key');

      await new Promise(r => setTimeout(r, 100));

      expect(mockCreditService.deductCredits).not.toHaveBeenCalledWith(
        USER_ID,
        expect.any(Number),
        'Meeting AI summary',
        expect.anything(),
      );
    });

    it('should deduct credits for system key summary', async () => {
      mockGenerateText.mockResolvedValue('{"decisions":[],"nextActions":[],"openIssues":[]}');
      mockTranscriptRepo.findAll.mockResolvedValue([{ text: 'hello', startMs: 0 }]);

      mockSessionRepo.findOne
        .mockResolvedValueOnce(baseSession())
        .mockResolvedValueOnce(baseSession())
        .mockResolvedValueOnce(baseSession({ status: MeetingStatus.ENDED }))
        .mockResolvedValueOnce(baseSession({ language: 'ko' }));

      await service.endSession(SESSION_ID, USER_ID);

      await new Promise(r => setTimeout(r, 100));

      expect(mockCreditService.deductCredits).toHaveBeenCalledWith(
        USER_ID,
        5,
        'Meeting AI summary',
        expect.objectContaining({ sessionId: SESSION_ID, source: 'meeting_summary' }),
      );
    });
  });

  // ==========================================================================
  // addTranscript
  // ==========================================================================

  describe('addTranscript', () => {
    it('signals the agenda once after a new transcript commits and ignores idempotent replay', async () => {
      mockSessionRepo.findOne.mockResolvedValue(baseSession({
        options: { transcriptEnabled: true, summaryEnabled: true, agendaMode: true },
      }));
      const input = { text: '금요일에 배포합시다.', startMs: 1000, endMs: 2000 };
      const saved = await service.addTranscript(SESSION_ID, input, 'recording-chunk');
      mockTranscriptRepo.findOne.mockResolvedValueOnce(saved);
      await service.addTranscript(SESSION_ID, input, 'recording-chunk');

      expect(mockAgendaEvents.emit).toHaveBeenCalledTimes(1);
      expect(mockAgendaEvents.emit).toHaveBeenCalledWith(MEETING_TRANSCRIPT_PERSISTED, SESSION_ID);
      expect(mockTransactionCommitted.mock.invocationCallOrder[0]).toBeLessThan(mockAgendaEvents.emit.mock.invocationCallOrder[0]!);
    });

    it('should persist a transcript segment', async () => {
      const dto = {
        text: 'Hello everyone',
        startMs: 1000,
        endMs: 3000,
        speakerName: 'Alice',
        speakerId: 'user-alice',
        confidence: 0.95,
      };

      const result = await service.addTranscript(SESSION_ID, dto);

      expect(mockTranscriptRepo.build).toHaveBeenCalledWith(
        expect.objectContaining({
          sessionId: SESSION_ID,
          text: 'Hello everyone',
          startMs: 1000,
          endMs: 3000,
          speakerName: 'Alice',
        }),
      );
      expect(mockTranscriptRepo.save).toHaveBeenCalled();
      expect(result).toBeDefined();
    });

    it('should skip duplicate transcript segments and return existing row', async () => {
      const existingTranscript = {
        id: 'transcript-existing',
        sessionId: SESSION_ID,
        text: 'Hello everyone',
        startMs: 1000,
        createdAt: new Date(),
      };
      mockTranscriptRepo.findOne.mockResolvedValueOnce(existingTranscript);

      const result = await service.addTranscript(SESSION_ID, {
        text: 'Hello everyone',
        startMs: 1000,
        endMs: 3000,
      });

      expect(mockTranscriptRepo.save).not.toHaveBeenCalled();
      expect(result.id).toBe(existingTranscript.id);
      expect(mockManagerQuery).toHaveBeenCalledWith(
        'SELECT pg_advisory_xact_lock(hashtext($1))',
        [`meeting:transcript:${SESSION_ID}`],
      );
    });

    it('should throw BadRequestException when session is ended', async () => {
      mockSessionRepo.findOne.mockResolvedValue(baseSession({ status: MeetingStatus.ENDED }));

      await expect(
        service.addTranscript(SESSION_ID, { text: 'late', startMs: 0, endMs: 100 }),
      ).rejects.toThrow(BadRequestException);
    });

    it('allows only audio already accepted by the server to persist during a close', async () => {
      mockSessionRepo.findOne.mockResolvedValue(baseSession({ closingToken: 'owner-token' }));
      const input = { text: 'last segment', startMs: 0, endMs: 100 };

      await expect(service.addTranscript(SESSION_ID, input)).rejects.toThrow('Meeting is finishing');
      expect(mockTranscriptRepo.save).not.toHaveBeenCalled();
      expect(mockManagerQuery).toHaveBeenCalledWith(
        'SELECT pg_advisory_xact_lock_shared(hashtextextended($1, 0))',
        [`meeting-audio:close:${SESSION_ID}`],
      );
      await expect(service.addTranscript(SESSION_ID, input, 'accepted-audio')).resolves.toBeDefined();
      expect(mockTranscriptRepo.save).toHaveBeenCalledTimes(1);
    });

    it('should handle optional fields with defaults', async () => {
      await service.addTranscript(SESSION_ID, { text: 'test', startMs: 0, endMs: 100 });

      expect(mockTranscriptRepo.build).toHaveBeenCalledWith(
        expect.objectContaining({
          speakerId: null,
          speakerName: null,
          speakerColor: null,
          confidence: 0,
          isStructured: false,
        }),
      );
    });

    it('should normalize epoch-based timestamps to meeting-elapsed milliseconds', async () => {
      const startedAt = new Date(1_700_000_000_000);
      mockSessionRepo.findOne.mockResolvedValue(
        baseSession({
          startedAt,
          status: MeetingStatus.ACTIVE,
        }),
      );

      await service.addTranscript(SESSION_ID, {
        text: 'timestamp test',
        startMs: startedAt.getTime() + 1_200,
        endMs: startedAt.getTime() + 2_400,
      });

      expect(mockTranscriptRepo.build).toHaveBeenCalledWith(
        expect.objectContaining({
          startMs: 1_200,
          endMs: 2_400,
        }),
      );
    });
  });

  describe('extractRelations', () => {
    beforeEach(() => {
      mockSessionRepo.findOne.mockResolvedValue(baseSession());
    });

    const rawRelationJson = JSON.stringify({
      entities: [
        { id: 'e-1', label: 'Alice', type: 'person', description: 'Product owner' },
        { id: 'e-2', label: 'Sprint', type: 'feature', description: 'Q2 planning' },
      ],
      relations: [{ id: 'r-1', source: 'e-1', target: 'e-2', label: 'owns' }],
    });

    it('should extract entities and relations and persist credits', async () => {
      mockGenerateText.mockResolvedValue(rawRelationJson);
      mockTranscriptRepo.findAll.mockResolvedValue([{ speakerName: 'Alice', text: 'Sprint plan', startMs: 0 }]);

      const result = await service.extractRelations(SESSION_ID, USER_ID);

      expect(mockGenerateText).toHaveBeenCalled();
      expect(mockCreditService.deductCredits).toHaveBeenCalledWith(
        USER_ID,
        expect.any(Number),
        'Meeting relation extraction',
        expect.objectContaining({
          sessionId: SESSION_ID,
          source: 'meeting_relation_extraction',
        }),
      );
      expect(result.entities).toHaveLength(2);
      expect(result.suggestedEdges).toHaveLength(1);
    });

    it('should normalize AI provider errors to InternalServerErrorException', async () => {
      mockGenerateText.mockRejectedValueOnce(new Error('AI timeout'));
      mockTranscriptRepo.findAll.mockResolvedValue([{ speakerName: 'Alice', text: 'Hello', startMs: 0 }]);

      await expect(service.extractRelations(SESSION_ID, USER_ID)).rejects.toThrow(
        InternalServerErrorException,
      );
    });

    it('should propagate credit deduction failure as internal server error', async () => {
      mockGenerateText.mockResolvedValue(rawRelationJson);
      mockTranscriptRepo.findAll.mockResolvedValue([{ speakerName: 'Alice', text: 'Hello', startMs: 0 }]);
      mockCreditService.deductCredits.mockRejectedValueOnce(new Error('Billing failed'));

      await expect(service.extractRelations(SESSION_ID, USER_ID)).rejects.toThrow(
        InternalServerErrorException,
      );
    });
  });

  // ==========================================================================
  // Queries
  // ==========================================================================

  describe('getSession', () => {
    it('should return session by ID', async () => {
      const session = await service.getSession(SESSION_ID);
      expect(session.id).toBe(SESSION_ID);
    });

    it('should throw NotFoundException when not found', async () => {
      mockSessionRepo.findOne.mockResolvedValue(null);
      await expect(service.getSession('nonexistent')).rejects.toThrow(NotFoundException);
    });
  });

  describe('getSessionsByCanvas', () => {
    it('should return sessions ordered by createdAt DESC', async () => {
      const sessions = [baseSession(), baseSession({ id: 'sess-2' })];
      mockSessionRepo.findAll.mockResolvedValue(sessions);

      const result = await service.getSessionsByCanvas(CANVAS_ID);

      expect(result).toHaveLength(2);
      expect(mockSessionRepo.findAll).toHaveBeenCalledWith({
        where: { canvasId: CANVAS_ID },
        order: { createdAt: 'DESC' },
      });
    });
  });

  describe('getTranscripts', () => {
    it('should return transcripts ordered by startMs ASC', async () => {
      const transcripts = [
        { id: 't1', text: 'first', startMs: 100 },
        { id: 't2', text: 'second', startMs: 200 },
      ];
      mockTranscriptRepo.findAll.mockResolvedValue(transcripts);

      const result = await service.getTranscripts(SESSION_ID);

      expect(result).toHaveLength(2);
      expect(mockTranscriptRepo.findAll).toHaveBeenCalledWith({
        where: { sessionId: SESSION_ID },
        order: { startMs: 'ASC' },
      });
    });
  });

  describe('exportMeetingMinutesMarkdown', () => {
    it('should serialize session metadata, summary, and transcripts as Markdown', async () => {
      mockSessionRepo.findOne.mockResolvedValue(
        baseSession({
          title: 'Sprint Planning / Q2',
          status: MeetingStatus.ENDED,
          language: 'en',
          startedAt: new Date('2026-05-12T01:00:00.000Z'),
          endedAt: new Date('2026-05-12T01:30:00.000Z'),
          totalDurationSeconds: 1800,
          summary: {
            decisions: ['Ship Markdown export first'],
            nextActions: ['Add PDF export later'],
            openIssues: ['Share link policy'],
          },
        }),
      );
      mockTranscriptRepo.findAll.mockResolvedValue([
        {
          id: 't1',
          sessionId: SESSION_ID,
          speakerName: 'Alice',
          text: 'We should ship Markdown first.',
          startMs: 0,
          endMs: 5000,
        },
        {
          id: 't2',
          sessionId: SESSION_ID,
          speakerName: null,
          text: 'PDF can follow after the MVP.',
          startMs: 65_000,
          endMs: 70_000,
        },
      ]);

      const result = await service.exportMeetingMinutesMarkdown(SESSION_ID, USER_ID);

      expect(result.filename).toBe('sprint-planning-q2.md');
      expect(result.content).toContain('# Sprint Planning / Q2');
      expect(result.content).toContain('- **Status:** ended');
      expect(result.content).toContain('- **Duration:** 30m');
      expect(result.content).toContain('## Summary');
      expect(result.content).toContain('- Ship Markdown export first');
      expect(result.content).toContain('## Transcript');
      expect(result.content).toContain('- `[00:00]` **Alice:** We should ship Markdown first.');
      expect(result.content).toContain('- `[01:05]` PDF can follow after the MVP.');
      expect(checkCanvasPermission).toHaveBeenCalledWith(USER_ID, CANVAS_ID, CanvasPermissionRole.VIEWER);
      expect(mockTranscriptRepo.findAll).toHaveBeenCalledWith({
        where: { sessionId: SESSION_ID },
        order: { startMs: 'ASC' },
      });
    });

    it('should require the session host', async () => {
      await expect(service.exportMeetingMinutesMarkdown(SESSION_ID, 'other-user')).rejects.toThrow(
        ForbiddenException,
      );
      expect(mockTranscriptRepo.findAll).not.toHaveBeenCalled();
    });
  });

  describe('meeting access for relation extraction and recordings', () => {
    it('denies relationship extraction before reading transcripts or invoking AI for an unrelated account', async () => {
      checkCanvasPermission.mockResolvedValue(false);

      await expect(service.extractRelations(SESSION_ID, 'unrelated-user')).rejects.toThrow(ForbiddenException);
      expect(checkCanvasPermission).toHaveBeenCalledWith('unrelated-user', CANVAS_ID, CanvasPermissionRole.EDITOR);
      expect(mockTranscriptRepo.findAll).not.toHaveBeenCalled();
      expect(mockGenerateText).not.toHaveBeenCalled();
    });

    it('signs a recording URL only for the host with current viewing rights', async () => {
      const recordingUrl = 'meeting-recordings/session-001.webm';
      mockSessionRepo.findOne.mockResolvedValue(baseSession({ recordingUrl }));

      await expect(service.getRecordingUrl(SESSION_ID, 'shared-viewer')).rejects.toThrow(ForbiddenException);
      checkCanvasPermission.mockResolvedValueOnce(false);
      await expect(service.getRecordingUrl(SESSION_ID, USER_ID)).rejects.toThrow(ForbiddenException);
      expect(mockStorageService.getSignedUrl).not.toHaveBeenCalled();

      await expect(service.getRecordingUrl(SESSION_ID, USER_ID)).resolves.toEqual({
        url: 'http://localhost/signed-url', expiresIn: 3600,
      });
      expect(checkCanvasPermission).toHaveBeenCalledWith(USER_ID, CANVAS_ID, CanvasPermissionRole.VIEWER);
      expect(mockStorageService.getSignedUrl).toHaveBeenCalledWith(recordingUrl, 3600);
    });
  });

  // ==========================================================================
  // parseSummary (private — tested via endSession summary flow)
  // ==========================================================================

  describe('parseSummary edge cases (via endSession)', () => {
    beforeEach(() => {
      mockTranscriptRepo.findAll.mockResolvedValue([{ text: 'some text', startMs: 0 }]);
      mockSessionRepo.findOne
        .mockResolvedValueOnce(baseSession())
        .mockResolvedValueOnce(baseSession())
        .mockResolvedValueOnce(baseSession({ status: MeetingStatus.ENDED }))
        .mockResolvedValueOnce(baseSession({ language: 'ko' }));
    });

    it('should handle markdown-fenced JSON summary', async () => {
      mockGenerateText.mockResolvedValue(
        '```json\n{"decisions":["D1"],"nextActions":["A1"],"openIssues":["I1"]}\n```',
      );

      await service.endSession(SESSION_ID, USER_ID);
      await new Promise(r => setTimeout(r, 100));

      expect(mockSessionRepo.update).toHaveBeenCalledWith(
        SESSION_ID,
        expect.objectContaining({
          summary: { decisions: ['D1'], nextActions: ['A1'], openIssues: ['I1'] },
        }),
      );
    });

    it('should store null summary when provider returns invalid JSON', async () => {
      mockGenerateText.mockResolvedValue('This is not JSON at all');

      await service.endSession(SESSION_ID, USER_ID);
      await new Promise(r => setTimeout(r, 100));

      // parseSummary returns null for no JSON match
      expect(mockSessionRepo.update).toHaveBeenCalledWith(
        SESSION_ID,
        expect.objectContaining({ summary: null }),
      );
    });

    it('should skip summary when no transcripts exist', async () => {
      mockTranscriptRepo.findAll.mockResolvedValue([]);
      mockSessionRepo.findOne
        .mockReset()
        .mockResolvedValueOnce(baseSession())
        .mockResolvedValueOnce(baseSession())
        .mockResolvedValueOnce(baseSession({ status: MeetingStatus.ENDED }));

      await service.endSession(SESSION_ID, USER_ID);
      await new Promise(r => setTimeout(r, 100));

      // Should not call LLM when no transcripts
      expect(mockGenerateText).not.toHaveBeenCalled();
    });
  });
});
