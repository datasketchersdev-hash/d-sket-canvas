/**
 * MeetingController Unit Tests — TEST-MEETING-001
 *
 * REST 엔드포인트 위임 검증:
 * - startSession, pauseSession, resumeSession, endSession
 * - addTranscript (REST 폴백): DB 저장 + Redis 버퍼 추가
 * - transcribeAudio: 오디오 업로드를 큐로 위임하고 ingest 상태 계약 검증
 * - getMeetingHistory, getDiagramSnapshot, saveDiagramSnapshot
 * - searchTranscripts: 빈 쿼리 단락
 * - getSession, getSessionsByCanvas
 * - templates: createTemplate, getTemplates, getTemplateStartingState, linkTemplateSession
 */

import { Test, TestingModule } from '@nestjs/testing';
import { BadRequestException, ConflictException, ForbiddenException } from '@nestjs/common';
import { MeetingController } from '../meeting.controller';
import { MeetingService } from '../meeting.service';
import { MeetingTemplateService } from '../meeting-template.service';
import { MeetingDiagramService } from '../meeting-diagram.service';
import { MeetingTerminationService } from '../meeting-termination.service';
import { MeetingStructuringEventService } from '../meeting-structuring-event.service';
import { TranscriptBufferService } from '../transcript-buffer.service';
import { CanvasSTTProvider } from '../../../common/stt/providers/canvas-stt.provider';
import { WhisperProvider } from '../../../common/stt/providers/whisper.provider';
import { MeetingAudioSttQueueService } from '../meeting-audio-stt-queue.service';
import { MeetingStatus } from '../../../entities/meeting-session.entity';
import { CanvasPermissionRole } from '../../../entities/canvas-permission.entity';
import { EventEmitter2 } from '@nestjs/event-emitter';

describe('MeetingController', () => {
  let controller: MeetingController;

  const USER_ID = 'user-host-001';
  const OTHER_USER_ID = 'user-unrelated-001';
  const CANVAS_ID = 'canvas-001';
  const SESSION_ID = 'session-001';
  const TEMPLATE_ID = 'template-001';

  const mockMeetingService = {
    startSession: jest.fn(),
    pauseSession: jest.fn(),
    resumeSession: jest.fn(),
    addTranscript: jest.fn(),
    getMeetingHistory: jest.fn(),
    getDiagramSnapshot: jest.fn(),
    saveDiagramSnapshot: jest.fn(),
    searchTranscripts: jest.fn(),
    getSession: jest.fn(),
    getSessionAsHost: jest.fn(),
    requireCanvasAccess: jest.fn().mockResolvedValue(undefined),
    getSessionsByCanvas: jest.fn(),
    exportMeetingMinutesMarkdown: jest.fn(),
  };

  const mockTemplateService = {
    create: jest.fn(),
    getByCanvas: jest.fn(),
    getById: jest.fn(),
    buildStartingState: jest.fn(),
    linkSession: jest.fn(),
  };

  const mockTranscriptBufferService = {
    initSession: jest.fn().mockResolvedValue(undefined),
    bufferForStructuring: jest.fn().mockResolvedValue(null),
  };

  const mockMeetingDiagrams = {
    requireSessionAccess: jest.fn().mockResolvedValue({ status: MeetingStatus.ACTIVE }),
    run: jest.fn().mockResolvedValue(undefined),
    submitResult: jest.fn(),
  };

  const mockTermination = {
    end: jest.fn(),
    withTranscript: jest.fn(async (_sessionId: string, write: () => Promise<unknown>) => write()),
  };

  const mockCanvasSTTProvider = {
    isAvailable: jest.fn(),
  };

  const mockWhisperProvider = {
    transcribe: jest.fn(),
  };

  const mockEventEmitter = {
    emit: jest.fn(),
    emitAsync: jest.fn(),
  };

  const mockAudioQueue = {
    enqueue: jest.fn(),
  };

  const mockStructuringEventService = {
    listEvents: jest.fn(),
  };

  beforeEach(async () => {
    jest.clearAllMocks();
    // Reset shared mocks whose implementations may be changed by individual tests
    mockTranscriptBufferService.bufferForStructuring.mockResolvedValue(null);
    mockAudioQueue.enqueue.mockResolvedValue({ jobId: 'queue-123', status: 'queued' });

    const module: TestingModule = await Test.createTestingModule({
      controllers: [MeetingController],
      providers: [
        { provide: MeetingService, useValue: mockMeetingService },
        { provide: TranscriptBufferService, useValue: mockTranscriptBufferService },
        {
          provide: MeetingDiagramService,
          useValue: mockMeetingDiagrams,
        },
        { provide: CanvasSTTProvider, useValue: mockCanvasSTTProvider },
        { provide: WhisperProvider, useValue: mockWhisperProvider },
        { provide: MeetingAudioSttQueueService, useValue: mockAudioQueue },
        { provide: EventEmitter2, useValue: mockEventEmitter },
        { provide: MeetingTemplateService, useValue: mockTemplateService },
        { provide: MeetingStructuringEventService, useValue: mockStructuringEventService },
        { provide: MeetingTerminationService, useValue: mockTermination },
      ],
    }).compile();

    controller = module.get<MeetingController>(MeetingController);
  });

  // ==========================================================================
  // startSession
  // ==========================================================================

  describe('startSession', () => {
    it('should delegate to meetingService.startSession', async () => {
      const session = { id: SESSION_ID, status: MeetingStatus.ACTIVE };
      mockMeetingService.startSession.mockResolvedValue(session);

      const body = { canvasId: CANVAS_ID, title: 'Sprint Planning', language: 'ko' };
      const result = await controller.startSession(USER_ID, body as any);

      expect(mockMeetingService.startSession).toHaveBeenCalledWith(
        USER_ID,
        CANVAS_ID,
        'Sprint Planning',
        'ko',
        undefined,
      );
      expect(result).toEqual(session);
    });

    it('should pass options when provided', async () => {
      mockMeetingService.startSession.mockResolvedValue({});

      await controller.startSession(USER_ID, {
        canvasId: CANVAS_ID,
        title: 'Test',
        options: { transcriptEnabled: false, summaryEnabled: true },
      } as any);

      expect(mockMeetingService.startSession).toHaveBeenCalledWith(
        USER_ID,
        CANVAS_ID,
        'Test',
        undefined,
        { transcriptEnabled: false, summaryEnabled: true },
      );
    });

    it('should initialize mindmap mode for transcript/stateful pipeline', async () => {
      mockMeetingService.startSession.mockResolvedValue({ id: SESSION_ID } as any);

      await controller.startSession(USER_ID, {
        canvasId: CANVAS_ID,
        title: 'Test',
        language: 'ko',
        options: { mindmapMode: true },
      } as any);

      expect(mockTranscriptBufferService.initSession).toHaveBeenCalledWith(SESSION_ID, true);
    });
  });

  // ==========================================================================
  // pauseSession
  // ==========================================================================

  describe('pauseSession', () => {
    it('should delegate to meetingService.pauseSession', async () => {
      const paused = { id: SESSION_ID, status: MeetingStatus.PAUSED };
      mockMeetingService.pauseSession.mockResolvedValue(paused);

      const result = await controller.pauseSession(SESSION_ID, USER_ID);

      expect(mockMeetingService.pauseSession).toHaveBeenCalledWith(SESSION_ID, USER_ID);
      expect(result).toEqual(paused);
    });
  });

  // ==========================================================================
  // resumeSession
  // ==========================================================================

  describe('resumeSession', () => {
    it('should delegate to meetingService.resumeSession', async () => {
      const resumed = { id: SESSION_ID, status: MeetingStatus.ACTIVE };
      mockMeetingService.resumeSession.mockResolvedValue(resumed);

      const result = await controller.resumeSession(SESSION_ID, USER_ID);

      expect(mockMeetingService.resumeSession).toHaveBeenCalledWith(SESSION_ID, USER_ID);
      expect(result).toEqual(resumed);
    });
  });

  // ==========================================================================
  // endSession
  // ==========================================================================

  describe('endSession', () => {
    it('delegates the authenticated actor to the termination service', async () => {
      const ended = { id: SESSION_ID, status: MeetingStatus.ENDED };
      mockTermination.end.mockResolvedValueOnce(ended);

      const result = await controller.endSession(SESSION_ID, USER_ID);

      expect(mockTermination.end).toHaveBeenCalledWith(SESSION_ID, USER_ID);
      expect(result).toEqual(ended);
    });
  });

  // ==========================================================================
  // addTranscript (REST 폴백)
  // ==========================================================================

  describe('addTranscript', () => {
    const body = {
      text: 'Hello everyone',
      startMs: 1000,
      endMs: 3000,
      speakerName: 'Alice',
    };

    it('checks write access before saving the transcript and adding it to the buffer', async () => {
      mockMeetingService.addTranscript.mockResolvedValue({ id: 'saved-transcript-1' });

      const result = await controller.addTranscript(SESSION_ID, body as any, USER_ID);

      expect(mockTermination.withTranscript).toHaveBeenCalledWith(SESSION_ID, expect.any(Function));
      expect(mockMeetingDiagrams.requireSessionAccess).toHaveBeenCalledWith(SESSION_ID, USER_ID);
      expect(mockMeetingService.addTranscript).toHaveBeenCalledWith(SESSION_ID, body);
      expect(mockTranscriptBufferService.bufferForStructuring).toHaveBeenCalledWith(
        SESSION_ID,
        'Hello everyone',
        undefined,
        'saved-transcript-1',
      );
      expect(mockMeetingDiagrams.requireSessionAccess.mock.invocationCallOrder[0]).toBeLessThan(
        mockMeetingService.addTranscript.mock.invocationCallOrder[0]!,
      );
      expect(result).toEqual({ success: true });
    });

    it('rejects an unauthorized transcript without writing or buffering it', async () => {
      mockMeetingDiagrams.requireSessionAccess.mockRejectedValueOnce(new ForbiddenException());

      await expect(controller.addTranscript(SESSION_ID, body, USER_ID)).rejects.toThrow(ForbiddenException);

      expect(mockMeetingService.addTranscript).not.toHaveBeenCalled();
      expect(mockTranscriptBufferService.bufferForStructuring).not.toHaveBeenCalled();
    });

    it('saves an agenda transcript without passing it to the legacy buffer', async () => {
      mockMeetingDiagrams.requireSessionAccess.mockResolvedValueOnce({
        status: MeetingStatus.ACTIVE, options: { agendaMode: true },
      });
      mockMeetingService.addTranscript.mockResolvedValueOnce({ id: 'agenda-transcript' });

      await expect(controller.addTranscript(SESSION_ID, body, USER_ID)).resolves.toEqual({ success: true });
      expect(mockMeetingService.addTranscript).toHaveBeenCalledWith(SESSION_ID, body);
      expect(mockTranscriptBufferService.bufferForStructuring).not.toHaveBeenCalled();
    });


    it('stops incoming text before writing when termination has started', async () => {
      mockTermination.withTranscript.mockRejectedValueOnce(new ConflictException('Meeting is finishing'));

      await expect(controller.addTranscript(SESSION_ID, body, USER_ID)).rejects.toThrow(ConflictException);

      expect(mockMeetingService.addTranscript).not.toHaveBeenCalled();
    });

    it('should skip buffer when text is empty', async () => {
      mockMeetingService.addTranscript.mockResolvedValue({});

      await controller.addTranscript(
        SESSION_ID,
        { text: '  ', startMs: 0, endMs: 100 } as any,
        USER_ID,
      );

      expect(mockTranscriptBufferService.bufferForStructuring).not.toHaveBeenCalled();
    });

    it('starts structuring with the saved mode when the buffer is ready', async () => {
      mockMeetingService.addTranscript.mockResolvedValue({});
      mockTranscriptBufferService.bufferForStructuring.mockResolvedValueOnce({ mindmapMode: true });

      const result = await controller.addTranscript(SESSION_ID, body as any, USER_ID);

      expect(mockMeetingDiagrams.run).toHaveBeenCalledWith(SESSION_ID, USER_ID, undefined, true);
      expect(result).toEqual({ success: true });
    });

    it('passes an explicit mode and keeps the saved transcript when buffering fails', async () => {
      mockMeetingService.addTranscript.mockResolvedValue({});
      mockTranscriptBufferService.bufferForStructuring.mockRejectedValueOnce(new Error('Redis unavailable'));

      const transcript = { ...body, mindmapMode: false };
      await expect(controller.addTranscript(SESSION_ID, transcript, USER_ID))
        .resolves.toEqual({ success: true });

      expect(mockMeetingService.addTranscript).toHaveBeenCalledWith(SESSION_ID, transcript);
      expect(mockTranscriptBufferService.bufferForStructuring).toHaveBeenCalledWith(
        SESSION_ID, body.text, false, undefined,
      );
      expect(mockMeetingDiagrams.run).not.toHaveBeenCalled();
    });
  });

  describe('batchReplayTranscripts', () => {
    it('reuses the current meeting mode when the replay triggers structuring', async () => {
      mockTranscriptBufferService.bufferForStructuring.mockResolvedValueOnce({ mindmapMode: true });
      const transcript = { text: 'Replay a decision', startMs: 0, endMs: 1000 };

      const result = await controller.batchReplayTranscripts(
        SESSION_ID, { transcripts: [transcript] }, USER_ID,
      );

      expect(mockTermination.withTranscript).toHaveBeenCalledWith(SESSION_ID, expect.any(Function));
      expect(mockMeetingService.getSessionAsHost).toHaveBeenCalledWith(SESSION_ID, USER_ID);
      expect(mockMeetingDiagrams.run).toHaveBeenCalledWith(SESSION_ID, USER_ID, undefined, true);
      expect(result).toMatchObject({ added: 1, structuringRounds: 1 });
    });
  });

  // ==========================================================================
  // transcribeAudio
  // ==========================================================================

  describe('transcribeAudio', () => {
    const queueResult = { jobId: 'queue-123', status: 'queued' as const };

    it('should throw BadRequestException when no audio file provided', async () => {
      await expect(
        controller.transcribeAudio(SESSION_ID, undefined, {}, 'ko', USER_ID),
      ).rejects.toThrow(BadRequestException);
    });

    it('should enqueue audio chunk and return ingest result', async () => {
      const file = { buffer: Buffer.alloc(3000, 0x55), mimetype: 'audio/webm' } as any;
      const result = await controller.transcribeAudio(
        SESSION_ID,
        file,
        {
          voiceChunkSeq: '4',
          clientCapturedAt: '1700000012345',
          clientDurationMs: '2800',
          providerHint: 'whisper-rest',
          chunkHash: 'abc123',
          retransmit: 'true',
          sourceId: 'recording-rest',
        },
        'ko',
        USER_ID,
      );

      expect(mockMeetingDiagrams.requireSessionAccess).toHaveBeenCalledWith(SESSION_ID, USER_ID);
      expect(mockAudioQueue.enqueue).toHaveBeenCalledWith({
        sessionId: SESSION_ID,
        userId: USER_ID,
        language: 'ko',
        audioBuffer: file.buffer,
        audioMimeType: 'audio/webm',
        meta: {
          chunkSeq: 4,
          clientCapturedAt: 1700000012345,
          clientDurationMs: 2800,
          providerHint: 'whisper-rest',
          chunkHash: 'abc123',
          retransmit: true,
          mimeType: undefined,
          sourceId: 'recording-rest',
        },
      });
      expect(mockMeetingDiagrams.requireSessionAccess.mock.invocationCallOrder[0]).toBeLessThan(
        mockAudioQueue.enqueue.mock.invocationCallOrder[0]!,
      );
      expect(result).toEqual(queueResult);
    });

    it('rejects unauthorized audio before enqueueing it or emitting status', async () => {
      const file = { buffer: Buffer.alloc(3000), mimetype: 'audio/webm' } as any;
      mockMeetingDiagrams.requireSessionAccess.mockRejectedValueOnce(new ForbiddenException());

      await expect(controller.transcribeAudio(SESSION_ID, file, {}, 'ko', USER_ID))
        .rejects.toThrow(ForbiddenException);

      expect(mockAudioQueue.enqueue).not.toHaveBeenCalled();
      expect(mockEventEmitter.emit).not.toHaveBeenCalled();
    });

    it('rejects audio once the meeting is already ended', async () => {
      const file = { buffer: Buffer.alloc(3000), mimetype: 'audio/webm' } as any;
      mockMeetingDiagrams.requireSessionAccess.mockResolvedValueOnce({ status: MeetingStatus.ENDED });

      await expect(controller.transcribeAudio(SESSION_ID, file, {}, 'ko', USER_ID))
        .rejects.toThrow(ConflictException);

      expect(mockAudioQueue.enqueue).not.toHaveBeenCalled();
      expect(mockEventEmitter.emit).not.toHaveBeenCalled();
    });

    it('should default to Korean when language not provided', async () => {
      const file = { buffer: Buffer.alloc(3000, 0x55) } as any;
      await controller.transcribeAudio(SESSION_ID, file, {}, undefined, USER_ID);

      expect(mockAudioQueue.enqueue).toHaveBeenCalledWith(
        expect.objectContaining({
          sessionId: SESSION_ID,
          userId: USER_ID,
          language: 'ko',
          audioBuffer: file.buffer,
        }),
      );
    });

    it.each(['ko', undefined])('queues English audio with the saved language when the client sends %s', async requested => {
      const file = { buffer: Buffer.alloc(3000), mimetype: 'audio/webm' } as any;
      mockMeetingDiagrams.requireSessionAccess.mockResolvedValueOnce({ status: MeetingStatus.ACTIVE, language: 'en' });

      await controller.transcribeAudio(SESSION_ID, file, {}, requested, USER_ID);

      expect(mockAudioQueue.enqueue).toHaveBeenCalledWith(expect.objectContaining({ language: 'en' }));
    });

    it('retains the client language as a fallback for a session without a saved language', async () => {
      const file = { buffer: Buffer.alloc(3000), mimetype: 'audio/webm' } as any;

      await controller.transcribeAudio(SESSION_ID, file, {}, ' ja-JP ', USER_ID);

      expect(mockAudioQueue.enqueue).toHaveBeenCalledWith(expect.objectContaining({ language: 'ja-JP' }));
    });

    it('should emit audio:received status event', async () => {
      const file = { buffer: Buffer.alloc(3000, 0x55) } as any;
      await controller.transcribeAudio(SESSION_ID, file, { chunkSeq: '12' }, 'ko', USER_ID);

      expect(mockEventEmitter.emit).toHaveBeenCalledWith(
        'meeting.audio.status',
        expect.objectContaining({
          event: 'audio:received',
          sessionId: SESSION_ID,
          chunkSeq: 12,
        }),
      );
      expect(mockMeetingService.addTranscript).not.toHaveBeenCalled();
    });

    it('should return skipped response for small chunks', async () => {
      mockAudioQueue.enqueue.mockResolvedValueOnce({ jobId: '', status: 'skipped', reason: 'chunk_too_small' });

      const file = { buffer: Buffer.alloc(1999) } as any;
      const result = await controller.transcribeAudio(SESSION_ID, file, {}, 'ko', USER_ID);

      expect(result).toEqual({ jobId: '', status: 'skipped', reason: 'chunk_too_small' });
    });

    it('should parse chunk metadata from request body', async () => {
      const file = { buffer: Buffer.alloc(3000), mimetype: 'audio/webm' } as any;
      await controller.transcribeAudio(
        SESSION_ID,
        file,
        {
          chunkSeq: '7',
          clientCapturedAt: '1700000000123',
          clientDurationMs: '3000',
          providerHint: 'whisper-rest',
          chunkHash: 'xy',
          retransmit: 'false',
          mimeType: 'audio/webm',
        },
        undefined,
        USER_ID,
      );

      expect(mockAudioQueue.enqueue).toHaveBeenCalledWith(
        expect.objectContaining({
          meta: expect.objectContaining({
            chunkSeq: 7,
            clientCapturedAt: 1700000000123,
            clientDurationMs: 3000,
            providerHint: 'whisper-rest',
            chunkHash: 'xy',
            retransmit: false,
            mimeType: 'audio/webm',
          }),
        }),
      );
    });
  });

  // ==========================================================================
  // getMeetingHistory
  // ==========================================================================

  describe('getMeetingHistory', () => {
    it('should delegate with parsed pagination params', async () => {
      const history = { items: [], total: 0, page: 2, limit: 10 };
      mockMeetingService.getMeetingHistory.mockResolvedValue(history);

      const result = await controller.getMeetingHistory(CANVAS_ID, {
        page: 2,
        limit: 10,
        status: 'ended',
      } as any, USER_ID);

      expect(mockMeetingService.getMeetingHistory).toHaveBeenCalledWith(CANVAS_ID, {
        page: 2,
        limit: 10,
        status: 'ended',
      });
      expect(result).toEqual(history);
      expect(mockMeetingService.requireCanvasAccess).toHaveBeenCalledWith(CANVAS_ID, USER_ID, CanvasPermissionRole.VIEWER);
    });

    it('should pass undefined for missing pagination params', async () => {
      mockMeetingService.getMeetingHistory.mockResolvedValue({ items: [] });

      await controller.getMeetingHistory(CANVAS_ID, {} as any, USER_ID);

      expect(mockMeetingService.getMeetingHistory).toHaveBeenCalledWith(CANVAS_ID, {
        page: undefined,
        limit: undefined,
        status: undefined,
      });
    });

    it('prevents an unrelated account from fetching private canvas history or the raw session list', async () => {
      mockMeetingService.requireCanvasAccess.mockRejectedValueOnce(new ForbiddenException());
      await expect(controller.getMeetingHistory(CANVAS_ID, { page: 1, limit: 20 }, OTHER_USER_ID))
        .rejects.toThrow(ForbiddenException);
      mockMeetingService.requireCanvasAccess.mockRejectedValueOnce(new ForbiddenException());
      await expect(controller.getSessionsByCanvas(CANVAS_ID, OTHER_USER_ID)).rejects.toThrow(ForbiddenException);

      expect(mockMeetingService.requireCanvasAccess).toHaveBeenCalledWith(CANVAS_ID, OTHER_USER_ID, CanvasPermissionRole.VIEWER);
      expect(mockMeetingService.getMeetingHistory).not.toHaveBeenCalled();
      expect(mockMeetingService.getSessionsByCanvas).not.toHaveBeenCalled();
    });
  });

  // ==========================================================================
  // getDiagramSnapshot / saveDiagramSnapshot
  // ==========================================================================

  describe('getDiagramSnapshot', () => {
    it('should delegate to meetingService.getDiagramSnapshot', async () => {
      const snapshot = { nodes: [], edges: [] };
      mockMeetingService.getDiagramSnapshot.mockResolvedValue(snapshot);

      const result = await controller.getDiagramSnapshot(SESSION_ID, USER_ID);

      expect(mockMeetingDiagrams.requireSessionAccess).toHaveBeenCalledWith(SESSION_ID, USER_ID, CanvasPermissionRole.VIEWER);
      expect(mockMeetingService.getDiagramSnapshot).toHaveBeenCalledWith(SESSION_ID);
      expect(result).toEqual(snapshot);
    });

    it('denies snapshot reads before loading the saved graph', async () => {
      mockMeetingDiagrams.requireSessionAccess.mockRejectedValueOnce(new ForbiddenException());
      await expect(controller.getDiagramSnapshot(SESSION_ID, OTHER_USER_ID)).rejects.toThrow(ForbiddenException);
      expect(mockMeetingService.getDiagramSnapshot).not.toHaveBeenCalled();
    });
  });

  describe('saveDiagramSnapshot', () => {
    it('should save snapshot and return ok', async () => {
      mockMeetingService.saveDiagramSnapshot.mockResolvedValue(undefined);

      const body = { nodes: [{ id: 'n1' }], edges: [] };
      const result = await controller.saveDiagramSnapshot(SESSION_ID, body, USER_ID);

      expect(mockMeetingService.getSessionAsHost).toHaveBeenCalledWith(SESSION_ID, USER_ID);
      expect(mockMeetingService.saveDiagramSnapshot).toHaveBeenCalledWith(SESSION_ID, body);
      expect(result).toEqual({ ok: true });
    });

    it('denies snapshot writes by a non-host even when a session ID is known', async () => {
      mockMeetingService.getSessionAsHost.mockRejectedValueOnce(new ForbiddenException());
      await expect(controller.saveDiagramSnapshot(SESSION_ID, { nodes: [], edges: [] }, OTHER_USER_ID))
        .rejects.toThrow(ForbiddenException);
      expect(mockMeetingService.saveDiagramSnapshot).not.toHaveBeenCalled();
    });
  });

  describe('structuringEvents', () => {
    it('requires viewer access to list committed structuring events', async () => {
      const events = [{ id: 'event-1' }];
      mockStructuringEventService.listEvents.mockResolvedValueOnce(events);

      await expect(controller.listStructuringEvents(SESSION_ID, USER_ID)).resolves.toBe(events);

      expect(mockMeetingDiagrams.requireSessionAccess)
        .toHaveBeenCalledWith(SESSION_ID, USER_ID, CanvasPermissionRole.VIEWER);
      expect(mockStructuringEventService.listEvents).toHaveBeenCalledWith(SESSION_ID, USER_ID);
    });

    it('delegates the submitted result and authenticated actor to the diagram service', async () => {
      const result = {
        additions: [
          {
            id: 'ai-node-1',
            type: 'node',
            data: { label: '결정 사항', position: { x: 0, y: 0 } },
          },
        ],
        modifications: [],
        removals: [],
        detectedStrategy: 'decision-tree',
      };
      const saved = {
        id: 'event-1',
        sessionId: SESSION_ID,
        runIndex: 3,
        result,
        createdAt: '2026-05-13T00:00:00.000Z',
      };
      mockMeetingDiagrams.submitResult.mockResolvedValueOnce(saved);

      const response = await controller.createStructuringEvent(
        SESSION_ID,
        USER_ID,
        { runIndex: 3, result },
      );

      expect(mockMeetingDiagrams.submitResult).toHaveBeenCalledWith(
        SESSION_ID,
        USER_ID,
        3,
        result,
      );
      expect(mockEventEmitter.emit).not.toHaveBeenCalled();
      expect(response).toBe(saved);
    });
  });

  describe('exportMarkdown', () => {
    it('should return Markdown and set download headers', async () => {
      mockMeetingService.exportMeetingMinutesMarkdown.mockResolvedValue({
        filename: 'sprint-planning.md',
        content: '# Sprint Planning',
      });
      const response = { setHeader: jest.fn() };

      const result = await controller.exportMarkdown(SESSION_ID, USER_ID, response as any);

      expect(mockMeetingService.exportMeetingMinutesMarkdown).toHaveBeenCalledWith(
        SESSION_ID,
        USER_ID,
      );
      expect(response.setHeader).toHaveBeenCalledWith(
        'Content-Type',
        'text/markdown; charset=utf-8',
      );
      expect(response.setHeader).toHaveBeenCalledWith(
        'Content-Disposition',
        `attachment; filename="sprint-planning.md"; filename*=UTF-8''sprint-planning.md`,
      );
      expect(result).toBe('# Sprint Planning');
    });
  });

  // ==========================================================================
  // searchTranscripts
  // ==========================================================================

  describe('searchTranscripts', () => {
    it('should return empty result for blank query', async () => {
      const result = await controller.searchTranscripts(USER_ID, { q: '  ' } as any);
      expect(result).toEqual({ items: [], total: 0, page: 1, limit: 20 });
      expect(mockMeetingService.searchTranscripts).not.toHaveBeenCalled();
    });

    it('should return empty result for missing query', async () => {
      const result = await controller.searchTranscripts(USER_ID, {} as any);
      expect(result).toEqual({ items: [], total: 0, page: 1, limit: 20 });
    });

    it('should delegate to meetingService.searchTranscripts for valid query', async () => {
      const searchResult = { items: [{ text: 'React' }], total: 1, page: 1, limit: 20 };
      mockMeetingService.searchTranscripts.mockResolvedValue(searchResult);

      const result = await controller.searchTranscripts(USER_ID, {
        q: 'React',
        canvasId: CANVAS_ID,
        page: 1,
        limit: 20,
      } as any);

      expect(mockMeetingService.searchTranscripts).toHaveBeenCalledWith(USER_ID, 'React', {
        canvasId: CANVAS_ID,
        page: 1,
        limit: 20,
      });
      expect(result).toEqual(searchResult);
    });
  });

  // ==========================================================================
  // getSession / getSessionsByCanvas
  // ==========================================================================

  describe('getSession', () => {
    it('should delegate to meetingService.getSessionAsHost', async () => {
      const session = { id: SESSION_ID };
      mockMeetingService.getSessionAsHost.mockResolvedValue(session);

      const result = await controller.getSession(SESSION_ID, USER_ID);

      expect(mockMeetingService.getSessionAsHost).toHaveBeenCalledWith(SESSION_ID, USER_ID, CanvasPermissionRole.VIEWER);
      expect(result).toEqual(session);
    });
  });

  describe('getSessionsByCanvas', () => {
    it('should delegate to meetingService.getSessionsByCanvas', async () => {
      const sessions = [{ id: SESSION_ID }];
      mockMeetingService.getSessionsByCanvas.mockResolvedValue(sessions);

      const result = await controller.getSessionsByCanvas(CANVAS_ID, USER_ID);

      expect(mockMeetingService.getSessionsByCanvas).toHaveBeenCalledWith(CANVAS_ID);
      expect(result).toEqual(sessions);
    });

    it('does not return the recording object key to a permitted non-host viewer', async () => {
      const recordingUrl = 'meeting-recordings/meeting.webm';
      mockMeetingService.getSessionsByCanvas.mockResolvedValue([{ id: SESSION_ID, hostUserId: USER_ID, recordingUrl }]);
      const result = await controller.getSessionsByCanvas(CANVAS_ID, 'shared-viewer');

      expect(mockMeetingService.requireCanvasAccess).toHaveBeenCalledWith(CANVAS_ID, 'shared-viewer', CanvasPermissionRole.VIEWER);
      expect(result).toEqual([{ id: SESSION_ID, hostUserId: USER_ID, recordingUrl: null }]);
    });
  });

  // ==========================================================================
  // Template endpoints (in MeetingController)
  // ==========================================================================

  describe('createTemplate', () => {
    it('should delegate to meetingTemplateService.create', async () => {
      const template = { id: TEMPLATE_ID };
      mockTemplateService.create.mockResolvedValue(template);

      const dto = { canvasId: CANVAS_ID, name: 'Weekly Standup' };
      const result = await controller.createTemplate(USER_ID, dto as any);

      expect(mockMeetingService.requireCanvasAccess).toHaveBeenCalledWith(CANVAS_ID, USER_ID, CanvasPermissionRole.EDITOR);
      expect(mockTemplateService.create).toHaveBeenCalledWith(USER_ID, dto);
      expect(result).toEqual(template);
    });
  });

  describe('getTemplates', () => {
    it('should delegate to meetingTemplateService.getByCanvas', async () => {
      const templates = [{ id: TEMPLATE_ID }];
      mockTemplateService.getByCanvas.mockResolvedValue(templates);

      const result = await controller.getTemplates(CANVAS_ID, USER_ID);

      expect(mockMeetingService.requireCanvasAccess).toHaveBeenCalledWith(CANVAS_ID, USER_ID, CanvasPermissionRole.VIEWER);
      expect(mockTemplateService.getByCanvas).toHaveBeenCalledWith(CANVAS_ID);
      expect(result).toEqual(templates);
    });
  });

  describe('getTemplateStartingState', () => {
    it('should delegate to meetingTemplateService.buildStartingState', async () => {
      const state = { template: {}, carryoverNodes: [], openIssues: [] };
      mockTemplateService.getById.mockResolvedValue({ canvasId: CANVAS_ID });
      mockTemplateService.buildStartingState.mockResolvedValue(state);

      const result = await controller.getTemplateStartingState(USER_ID, TEMPLATE_ID);

      expect(mockTemplateService.buildStartingState).toHaveBeenCalledWith(TEMPLATE_ID, USER_ID);
      expect(result).toEqual(state);
    });
  });

  describe('linkTemplateSession', () => {
    it('should delegate to meetingTemplateService.linkSession and return success', async () => {
      mockTemplateService.linkSession.mockResolvedValue(undefined);
      mockTemplateService.getById.mockResolvedValue({ canvasId: CANVAS_ID });
      mockMeetingService.getSessionAsHost.mockResolvedValue({ canvasId: CANVAS_ID });

      const result = await controller.linkTemplateSession(TEMPLATE_ID, SESSION_ID, USER_ID);

      expect(mockTemplateService.linkSession).toHaveBeenCalledWith(TEMPLATE_ID, SESSION_ID);
      expect(result).toEqual({ success: true });
    });

    it('rejects a link between different canvases even when the user owns both records', async () => {
      mockTemplateService.getById.mockResolvedValue({ canvasId: CANVAS_ID });
      mockMeetingService.getSessionAsHost.mockResolvedValue({ canvasId: 'different-canvas' });
      await expect(controller.linkTemplateSession(TEMPLATE_ID, SESSION_ID, USER_ID)).rejects.toThrow(ForbiddenException);
      expect(mockTemplateService.linkSession).not.toHaveBeenCalled();
    });
  });
});
