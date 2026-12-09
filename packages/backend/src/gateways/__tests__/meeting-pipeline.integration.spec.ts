/**
 * Meeting Pipeline Integration Tests — MEETING-PIPELINE-INT-001
 *
 * CanvasGateway의 Meeting 관련 Socket.IO 핸들러를 통합 테스트:
 * - meeting:join → meeting room 참여 + 응답
 * - meeting:transcript → DB 저장 + 버퍼에 구조화 판단 위임
 * - meeting:structured 브로드캐스트 (모킹)
 *
 * 실제 소켓 연결 없이 게이트웨이 메서드를 직접 호출하는 방식.
 */

import { Test, TestingModule } from '@nestjs/testing';
import { ConflictException, ForbiddenException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { ConfigService } from '@nestjs/config';
import { CanvasGateway } from '../canvas.gateway';
import { SyncService } from '../../services/sync.service';
import { SessionService } from '../../services/session.service';
import { OTService } from '../../services/ot.service';
import { MeetingService } from '../../modules/meeting/meeting.service';
import { MeetingDiagramService } from '../../modules/meeting/meeting-diagram.service';
import { MeetingTerminationService } from '../../modules/meeting/meeting-termination.service';
import { TranscriptBufferService } from '../../modules/meeting/transcript-buffer.service';
import { MeetingAudioSttQueueService } from '../../modules/meeting/meeting-audio-stt-queue.service';
import { CreditService } from '../../modules/credit/credit.service';
import { UserAiKeyService } from '../../modules/ai/services/user-ai-key.service';
import { RedisConfigService } from '../../common/config/redis.config';
import { MeetingStatus } from '../../entities/meeting-session.entity';

describe('Meeting Pipeline Integration', () => {
  let gateway: CanvasGateway;

  const mockUserId = 'user-meeting-001';
  const mockSessionId = 'session-meeting-001';
  const mockCanvasId = 'canvas-meeting-001';
  const savedTranscript = {
    id: 'transcript-001',
    sessionId: mockSessionId,
    text: 'test transcript',
    startMs: BigInt(5000),
    endMs: BigInt(8000),
    confidence: 0.95,
  };

  // ── Mock socket factory ──
  const createMockSocket = (overrides: Record<string, unknown> = {}): any => ({
    id: 'socket-meeting-001',
    join: jest.fn(),
    leave: jest.fn(),
    to: jest.fn().mockReturnThis(),
    emit: jest.fn(),
    handshake: {
      auth: { token: 'mock-jwt' },
      headers: {},
      time: new Date().toString(),
      address: '127.0.0.1',
      xdomain: false,
      secure: false,
      issued: Date.now(),
      url: '/canvas',
      query: {},
    },
    data: {
      isAuthenticated: true,
      userId: mockUserId,
      user: { id: mockUserId, name: 'Test User' },
    },
    rooms: new Set(),
    disconnect: jest.fn(),
    ...overrides,
  });

  // ── Mock services ──
  const mockMeetingService = {
    startSession: jest.fn(),
    stopSession: jest.fn(),
    getSession: jest.fn().mockResolvedValue({
      id: mockSessionId,
      canvasId: mockCanvasId,
      status: MeetingStatus.ACTIVE,
    }),
    addTranscript: jest.fn(async (_sessionId, transcript) => ({
      ...savedTranscript, text: transcript.text, speakerColor: transcript.speakerColor ?? null,
    })),
  };

  const mockTranscriptBufferService = {
    initSession: jest.fn(),
    bufferForStructuring: jest.fn().mockResolvedValue(null),
  };

  const mockMeetingAudioSttQueueService = {
    enqueue: jest.fn().mockResolvedValue({ status: 'queued', jobId: 'job-1' }),
  };

  const mockSyncService = {
    checkCanvasAccess: jest.fn().mockResolvedValue(true),
    checkCanvasWriteAccess: jest.fn().mockResolvedValue({ id: mockCanvasId, ownerId: mockUserId }),
    getCanvasState: jest.fn().mockResolvedValue({ nodes: [], edges: [], version: 1 }),
    applyOperation: jest.fn().mockResolvedValue({ success: true, version: 2 }),
    syncClient: jest.fn(),
  };

  const mockServer = {
    to: jest.fn().mockReturnThis(),
    emit: jest.fn(),
    in: jest.fn().mockReturnThis(),
    socketsJoin: jest.fn(),
    socketsLeave: jest.fn(),
  };

  const mockMeetingDiagrams = {
    requireSessionAccess: jest.fn().mockResolvedValue({ status: MeetingStatus.ACTIVE }),
    run: jest.fn().mockResolvedValue(undefined),
  };

  const mockTermination = {
    end: jest.fn(),
    withTranscript: jest.fn(async (_sessionId: string, write: () => Promise<unknown>) => write()),
  };

  beforeEach(async () => {
    jest.clearAllMocks();

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        CanvasGateway,
        { provide: SyncService, useValue: mockSyncService },
        {
          provide: SessionService,
          useValue: {
            addClient: jest.fn(),
            removeClient: jest.fn(),
            getClientsInRoom: jest.fn().mockReturnValue([]),
            addUserToCanvas: jest.fn(),
            removeUserFromCanvas: jest.fn(),
            removeUserBySocketId: jest
              .fn()
              .mockResolvedValue({ canvasId: mockCanvasId, userId: mockUserId }),
            getCanvasParticipants: jest.fn().mockResolvedValue([]),
            updateCursor: jest.fn(),
            updateSelection: jest.fn(),
            refreshSession: jest.fn(),
            getClientInfo: jest.fn(),
          },
        },
        {
          provide: OTService,
          useValue: {
            generateOperationId: jest.fn().mockReturnValue('op-1'),
            transform: jest.fn(),
          },
        },
        {
          provide: JwtService,
          useValue: {
            verify: jest
              .fn()
              .mockReturnValue({ sub: mockUserId, email: 'test@test.com', name: 'Test' }),
            verifyAsync: jest
              .fn()
              .mockResolvedValue({ sub: mockUserId, email: 'test@test.com', name: 'Test' }),
          },
        },
        { provide: ConfigService, useValue: { get: jest.fn().mockReturnValue(undefined) } },
        { provide: MeetingService, useValue: mockMeetingService },
        { provide: MeetingDiagramService, useValue: mockMeetingDiagrams },
        { provide: MeetingTerminationService, useValue: mockTermination },
        { provide: TranscriptBufferService, useValue: mockTranscriptBufferService },
        { provide: MeetingAudioSttQueueService, useValue: mockMeetingAudioSttQueueService },
        { provide: CreditService, useValue: { deductCredits: jest.fn(), getBalance: jest.fn() } },
        { provide: UserAiKeyService, useValue: { getDecryptedKey: jest.fn(), hasKey: jest.fn() } },
        {
          provide: RedisConfigService,
          useValue: {
            getClient: jest.fn().mockReturnValue({
              pipeline: jest.fn().mockReturnValue({
                incr: jest.fn().mockReturnThis(),
                ttl: jest.fn().mockReturnThis(),
                exec: jest.fn().mockResolvedValue([]),
              }),
              get: jest.fn().mockResolvedValue(null),
              set: jest.fn().mockResolvedValue('OK'),
              del: jest.fn().mockResolvedValue(1),
            }),
          },
        },
      ],
    }).compile();

    gateway = module.get<CanvasGateway>(CanvasGateway);
    (gateway as any).server = mockServer;
  });

  describe('meeting.audio events', () => {
    it('enqueues base64 audio chunks for backend meeting audio stream', async () => {
      const socket = createMockSocket();

      const result = await gateway.handleMeetingAudioStream(socket, {
        sessionId: mockSessionId,
        audio: 'AAAA',
        language: 'ko',
        chunkSeq: 7,
        clientCapturedAt: 1020,
        clientDurationMs: 120,
        mimeType: 'audio/webm',
        sourceId: 'recording-ws',
      });

      expect(result.success).toBe(true);
      expect(mockMeetingDiagrams.requireSessionAccess).toHaveBeenCalledWith(mockSessionId, mockUserId);
      expect(mockMeetingAudioSttQueueService.enqueue).toHaveBeenCalledWith(
        expect.objectContaining({
          sessionId: mockSessionId,
          userId: mockUserId,
          language: 'ko',
          audioMimeType: 'audio/webm',
          meta: expect.objectContaining({
            chunkSeq: 7, clientCapturedAt: 1020, clientDurationMs: 120, sourceId: 'recording-ws',
          }),
        }),
      );
      expect(mockMeetingDiagrams.requireSessionAccess.mock.invocationCallOrder[0]).toBeLessThan(
        mockMeetingAudioSttQueueService.enqueue.mock.invocationCallOrder[0]!,
      );
    });

    it.each([['en', 'ko'], ['en', undefined], ['ja-JP', 'ko']])('keeps the saved %s language when WS sends %s', async (language, requested) => {
      mockMeetingDiagrams.requireSessionAccess.mockResolvedValueOnce({ status: MeetingStatus.ACTIVE, language });

      await expect(gateway.handleMeetingAudioStream(createMockSocket(), {
        sessionId: mockSessionId,
        audio: 'AAAA',
        ...(requested === undefined ? {} : { language: requested }),
      })).resolves.toMatchObject({ success: true });

      expect(mockMeetingAudioSttQueueService.enqueue).toHaveBeenCalledWith(expect.objectContaining({ language }));
    });

    it('rejects malformed audio stream payload', async () => {
      const socket = createMockSocket();

      const result = await (gateway as unknown as {
        handleMeetingAudioStream: (socket: any, payload: unknown) => Promise<{ success: boolean; error?: string }>;
      }).handleMeetingAudioStream(socket, { sessionId: mockSessionId, audio: null });

      expect(result.success).toBe(false);
      expect(result.error).toContain('Invalid payload');
      expect(mockMeetingAudioSttQueueService.enqueue).not.toHaveBeenCalled();
    });

    it('rejects audio before enqueuing when meeting write access is denied', async () => {
      mockMeetingDiagrams.requireSessionAccess.mockRejectedValueOnce(new ForbiddenException('Access denied'));

      const result = await gateway.handleMeetingAudioStream(createMockSocket(), {
        sessionId: mockSessionId,
        audio: 'AAAA',
      });

      expect(result).toEqual({ success: false, error: 'Access denied' });
      expect(mockMeetingAudioSttQueueService.enqueue).not.toHaveBeenCalled();
      expect(mockServer.emit).not.toHaveBeenCalled();
    });

    it('rejects audio before enqueueing if the meeting has ended', async () => {
      mockMeetingDiagrams.requireSessionAccess.mockResolvedValueOnce({ status: MeetingStatus.ENDED });

      const result = await gateway.handleMeetingAudioStream(createMockSocket(), {
        sessionId: mockSessionId, audio: 'AAAA',
      });

      expect(result).toEqual({ success: false, error: 'Meeting has already ended' });
      expect(mockMeetingAudioSttQueueService.enqueue).not.toHaveBeenCalled();
    });

    it.each([
      ['duplicate_chunk', { success: true }],
      ['audio_session_draining', { success: false, error: 'audio_session_draining' }],
    ])('maps the queue result %s to its socket acknowledgment', async (reason, expected) => {
      mockMeetingAudioSttQueueService.enqueue.mockResolvedValueOnce({ status: 'rejected', jobId: '', reason });

      await expect(gateway.handleMeetingAudioStream(createMockSocket(), {
        sessionId: mockSessionId, audio: 'AAAA',
      })).resolves.toEqual(expected);
    });

    it('forwards the committed row without writing it a second time', async () => {
      await (gateway as unknown as {
        handleMeetingAudioTranscript: (event: {
          userId: string;
          transcript: typeof savedTranscript;
        }) => Promise<void>;
      }).handleMeetingAudioTranscript({
        userId: mockUserId,
        transcript: savedTranscript,
      });

      expect(mockMeetingService.addTranscript).not.toHaveBeenCalled();
      expect(mockTranscriptBufferService.bufferForStructuring).toHaveBeenCalledWith(
        mockSessionId,
        savedTranscript.text,
        undefined,
        savedTranscript.id,
      );
      expect(mockServer.emit).toHaveBeenCalledWith('meeting:transcript', { transcript: savedTranscript });
    });

    it('broadcasts committed microphone speech in agenda mode without queuing a legacy graph', async () => {
      mockMeetingService.getSession.mockResolvedValueOnce({
        id: mockSessionId, canvasId: mockCanvasId, status: MeetingStatus.ACTIVE, options: { agendaMode: true },
      });
      await (gateway as unknown as {
        handleMeetingAudioTranscript: (event: { userId: string; transcript: typeof savedTranscript }) => Promise<void>;
      }).handleMeetingAudioTranscript({ userId: mockUserId, transcript: savedTranscript });

      expect(mockServer.emit).toHaveBeenCalledWith('meeting:transcript', { transcript: savedTranscript });
      expect(mockTranscriptBufferService.bufferForStructuring).not.toHaveBeenCalled();
      expect(mockMeetingDiagrams.run).not.toHaveBeenCalled();
    });

    it('broadcasts audio status events to the meeting room', () => {
      (gateway as unknown as {
        handleMeetingAudioStatus: (event: { sessionId: string; event: string; jobId?: string }) => void;
      }).handleMeetingAudioStatus({
        sessionId: mockSessionId,
        event: 'stt:processing',
        jobId: 'job-1',
      });

      expect(mockServer.to).toHaveBeenCalledWith(`meeting:${mockSessionId}`);
      expect(mockServer.emit).toHaveBeenCalledWith('stt:processing', {
        sessionId: mockSessionId,
        event: 'stt:processing',
        jobId: 'job-1',
      });
    });

    it('forwards committed structuring metadata to the meeting room', () => {
      const result = {
        additions: [
          {
            id: 'ai-node-1',
            type: 'node' as const,
            data: { label: '결정 사항', position: { x: 0, y: 0 } },
          },
        ],
        modifications: [],
        removals: [],
        detectedStrategy: 'decision-tree' as const,
      };

      gateway.handleMeetingDiagramEvent({
        sessionId: mockSessionId,
        event: 'meeting:structured',
        payload: { eventId: 'event-1', runIndex: 2, canvasVersion: 8, result },
      });

      expect(mockServer.to).toHaveBeenCalledTimes(1);
      expect(mockServer.to).toHaveBeenCalledWith(`meeting:${mockSessionId}`);
      expect(mockServer.emit).toHaveBeenCalledWith('meeting:structured', {
        sessionId: mockSessionId,
        eventId: 'event-1',
        runIndex: 2,
        canvasVersion: 8,
        result,
      });
    });

    it('reports a committed audio buffer failure back to the worker', async () => {
      mockTranscriptBufferService.bufferForStructuring.mockRejectedValueOnce(new Error('Redis unavailable'));
      const pending = (gateway as unknown as {
        handleMeetingAudioTranscript: (event: {
          userId: string;
          transcript: typeof savedTranscript;
        }) => Promise<void>;
      }).handleMeetingAudioTranscript({
        userId: mockUserId,
        transcript: savedTranscript,
      });

      await expect(pending).rejects.toThrow('Redis unavailable');
      expect(mockMeetingService.addTranscript).not.toHaveBeenCalled();
    });
  });

  // ========================================================================
  // meeting:join
  // ========================================================================

  describe('meeting:join', () => {
    it('should join the meeting room and return success', async () => {
      const socket = createMockSocket();

      const result = await gateway.handleMeetingJoin(socket, { sessionId: mockSessionId });

      expect(result.success).toBe(true);
      expect(socket.join).toHaveBeenCalledWith([`meeting:${mockSessionId}`, `meeting-access:${mockCanvasId}`]);
      expect(socket.data.meetingCanvasIds).toEqual({ [mockSessionId]: mockCanvasId });
      expect(mockMeetingService.getSession).toHaveBeenCalledWith(mockSessionId);
    });

    it('allows a permitted viewer to rejoin a paused meeting', async () => {
      mockMeetingService.getSession.mockResolvedValueOnce({
        id: mockSessionId,
        canvasId: mockCanvasId,
        status: MeetingStatus.PAUSED,
      });
      const socket = createMockSocket();

      const result = await gateway.handleMeetingJoin(socket, { sessionId: mockSessionId });

      expect(result).toEqual({ success: true });
      expect(mockSyncService.checkCanvasAccess).toHaveBeenCalledWith(mockCanvasId, mockUserId);
      expect(socket.join).toHaveBeenCalledWith([`meeting:${mockSessionId}`, `meeting-access:${mockCanvasId}`]);
    });

    it('should reject if session is not active', async () => {
      mockMeetingService.getSession.mockResolvedValueOnce({
        id: mockSessionId,
        canvasId: mockCanvasId,
        status: MeetingStatus.ENDED,
      });

      const socket = createMockSocket();
      const result = await gateway.handleMeetingJoin(socket, { sessionId: mockSessionId });

      expect(result.success).toBe(false);
      expect(result.error).toContain('not active');
    });

    it('should reject if user is not authenticated', async () => {
      const socket = createMockSocket({ data: {} });

      const result = await gateway.handleMeetingJoin(socket, { sessionId: mockSessionId });

      expect(result.success).toBe(false);
      expect(result.error).toContain('Not authenticated');
    });

    it('should reject if userId exists but user object is missing', async () => {
      const socket = createMockSocket({ data: { userId: mockUserId, isAuthenticated: true } });

      const result = await gateway.handleMeetingJoin(socket, { sessionId: mockSessionId });

      expect(result.success).toBe(false);
      expect(result.error).toContain('Not authenticated');
    });

    it('should reject if canvas access check fails', async () => {
      mockSyncService.checkCanvasAccess.mockRejectedValueOnce(new Error('Access denied'));

      const socket = createMockSocket();
      const result = await gateway.handleMeetingJoin(socket, { sessionId: mockSessionId });

      expect(result.success).toBe(false);
      expect(result.error).toContain('Access denied');
    });
  });

  // ========================================================================
  // meeting:transcript
  // ========================================================================

  describe('meeting:transcript', () => {
    it('checks write access then persists the transcript before delegating to the structuring buffer', async () => {
      const socket = createMockSocket();
      const transcript = { text: '오늘 회의 주제는 릴리스입니다', startMs: 5000, endMs: 8000 };

      const result = await gateway.handleMeetingTranscript(socket, {
        sessionId: mockSessionId,
        transcript,
      });

      expect(result.success).toBe(true);
      expect(mockTermination.withTranscript).toHaveBeenCalledWith(mockSessionId, expect.any(Function));
      expect(mockMeetingDiagrams.requireSessionAccess).toHaveBeenCalledWith(mockSessionId, mockUserId);
      expect(mockMeetingService.addTranscript).toHaveBeenCalledWith(mockSessionId, transcript);
      expect(mockTranscriptBufferService.bufferForStructuring).toHaveBeenCalledWith(
        mockSessionId,
        transcript.text,
        undefined,
        savedTranscript.id,
      );
      expect(mockMeetingDiagrams.requireSessionAccess.mock.invocationCallOrder[0]).toBeLessThan(
        mockMeetingService.addTranscript.mock.invocationCallOrder[0]!,
      );
      expect(mockMeetingService.addTranscript.mock.invocationCallOrder[0]).toBeLessThan(
        mockTranscriptBufferService.bufferForStructuring.mock.invocationCallOrder[0]!,
      );
    });

    it('does not persist, buffer or broadcast a transcript when write access is denied', async () => {
      mockMeetingDiagrams.requireSessionAccess.mockRejectedValueOnce(new ForbiddenException('Access denied'));

      const result = await gateway.handleMeetingTranscript(createMockSocket(), {
        sessionId: mockSessionId,
        transcript: { text: 'private transcript', startMs: 0, endMs: 1000 },
      });

      expect(result).toEqual({ success: false, error: 'Access denied' });
      expect(mockMeetingService.addTranscript).not.toHaveBeenCalled();
      expect(mockTranscriptBufferService.bufferForStructuring).not.toHaveBeenCalled();
      expect(mockServer.emit).not.toHaveBeenCalled();
    });

    it('does not accept new direct text when the meeting is finishing', async () => {
      mockTermination.withTranscript.mockRejectedValueOnce(new ConflictException('Meeting is finishing'));

      const result = await gateway.handleMeetingTranscript(createMockSocket(), {
        sessionId: mockSessionId,
        transcript: { text: 'late transcript', startMs: 0, endMs: 1000 },
      });

      expect(result).toEqual({ success: false, error: 'Meeting is finishing' });
      expect(mockMeetingService.addTranscript).not.toHaveBeenCalled();
      expect(mockServer.emit).not.toHaveBeenCalled();
    });

    it('should broadcast transcript to meeting room', async () => {
      const socket = createMockSocket();

      await gateway.handleMeetingTranscript(socket, {
        sessionId: mockSessionId,
        transcript: { text: 'hello', startMs: 0, endMs: 1000 },
      });

      expect(mockServer.to).toHaveBeenCalledWith(`meeting:${mockSessionId}`);
      expect(mockServer.emit).toHaveBeenCalledWith('meeting:transcript', {
        transcript: { ...savedTranscript, text: 'hello', speakerColor: null },
      });
    });

    it('forwards legacy epoch timestamps unchanged to persistence', async () => {
      const socket = createMockSocket();

      const result = await gateway.handleMeetingTranscript(socket, {
        sessionId: mockSessionId,
        transcript: { text: 'bigint test', startMs: 1775347200000, endMs: 1775347205000 },
      });

      expect(result.success).toBe(true);
      expect(mockMeetingService.addTranscript).toHaveBeenCalledWith(mockSessionId, {
        text: 'bigint test',
        startMs: 1775347200000,
        endMs: 1775347205000,
      });
    });

    it('does not trigger structuring when the buffer returns null', async () => {
      const socket = createMockSocket();

      await gateway.handleMeetingTranscript(socket, {
        sessionId: mockSessionId,
        transcript: { text: 'short', startMs: 0, endMs: 500 },
      });

      expect(mockMeetingDiagrams.run).not.toHaveBeenCalled();
    });

    it('delegates to the diagram service with the mode resolved by the buffer', async () => {
      mockTranscriptBufferService.bufferForStructuring.mockResolvedValueOnce({ mindmapMode: true });
      const socket = createMockSocket();

      await gateway.handleMeetingTranscript(socket, {
        sessionId: mockSessionId,
        transcript: {
          text: 'enough words to trigger the structuring pipeline now',
          startMs: 0,
          endMs: 5000,
          speakerColor: '#123abc',
        },
      });

      expect(mockMeetingDiagrams.run).toHaveBeenCalledWith(mockSessionId, mockUserId, '#123abc', true);
    });

    it('should reject if user is not authenticated', async () => {
      const socket = createMockSocket({ data: {} });

      const result = await gateway.handleMeetingTranscript(socket, {
        sessionId: mockSessionId,
        transcript: { text: 'test', startMs: 0, endMs: 100 },
      });

      expect(result.success).toBe(false);
    });

    it('should reject if userId exists but user object is missing', async () => {
      const socket = createMockSocket({ data: { userId: mockUserId, isAuthenticated: true } });

      const result = await gateway.handleMeetingTranscript(socket, {
        sessionId: mockSessionId,
        transcript: { text: 'test', startMs: 0, endMs: 100 },
      });

      expect(result.success).toBe(false);
      expect(result.error).toContain('Not authenticated');
    });

    it.each([true, false])('passes explicit mindmapMode %p from the client to the buffer', async (mindmapMode) => {
      const socket = createMockSocket();

      await gateway.handleMeetingTranscript(socket, {
        sessionId: mockSessionId,
        transcript: { text: 'mindmap mode test', startMs: 0, endMs: 1000 },
        mindmapMode,
      });

      expect(mockTranscriptBufferService.bufferForStructuring).toHaveBeenCalledWith(
        mockSessionId,
        'mindmap mode test',
        mindmapMode,
        savedTranscript.id,
      );
    });

    it('delegates blank text to the buffer without starting structuring', async () => {
      const socket = createMockSocket();

      await gateway.handleMeetingTranscript(socket, {
        sessionId: mockSessionId,
        transcript: { text: '   ', startMs: 0, endMs: 100 },
      });

      expect(mockTranscriptBufferService.bufferForStructuring).toHaveBeenCalledWith(
        mockSessionId, '   ', undefined, savedTranscript.id,
      );
      expect(mockMeetingDiagrams.run).not.toHaveBeenCalled();
    });
  });

  describe('meeting:start', () => {
    it('registers the host in both the meeting and its canvas access index', async () => {
      const socket = createMockSocket();
      mockMeetingService.startSession.mockResolvedValueOnce({ id: mockSessionId, canvasId: mockCanvasId });

      await expect(gateway.handleMeetingStart(socket, {
        canvasId: mockCanvasId,
        title: 'Local authorization fixture',
        options: { summaryEnabled: false },
      })).resolves.toMatchObject({ success: true });

      expect(socket.join).toHaveBeenCalledWith([`meeting:${mockSessionId}`, `meeting-access:${mockCanvasId}`]);
      expect(socket.data.meetingCanvasIds).toEqual({ [mockSessionId]: mockCanvasId });
    });
  });

  describe('meeting:end', () => {
    it('delegates termination before notifying the room and leaving it', async () => {
      const socket = createMockSocket();
      socket.data.meetingCanvasIds = { [mockSessionId]: mockCanvasId };
      const session = { id: mockSessionId, status: MeetingStatus.ENDED };
      mockTermination.end.mockResolvedValueOnce(session);

      const result = await gateway.handleMeetingEnd(socket, { sessionId: mockSessionId });

      expect(result).toEqual({ success: true });
      expect(mockTermination.end).toHaveBeenCalledWith(mockSessionId, mockUserId, expect.any(Function), undefined);
      expect(mockServer.to).toHaveBeenCalledWith(`meeting:${mockSessionId}`);
      expect(mockServer.emit).toHaveBeenCalledWith('meeting:ended', { session });
      expect(mockTermination.end.mock.invocationCallOrder[0]).toBeLessThan(
        mockServer.emit.mock.invocationCallOrder[0]!,
      );
      expect(socket.leave).toHaveBeenCalledWith(`meeting:${mockSessionId}`);
      expect(socket.leave).toHaveBeenCalledWith(`meeting-access:${mockCanvasId}`);
      expect(socket.data.meetingCanvasIds).toEqual({});
    });

    it('keeps the room open if termination fails', async () => {
      const socket = createMockSocket();
      mockTermination.end.mockRejectedValueOnce(new Error('Meeting audio is still processing'));

      await expect(gateway.handleMeetingEnd(socket, { sessionId: mockSessionId })).resolves.toEqual({
        success: false, error: 'Meeting audio is still processing',
      });

      expect(mockServer.emit).not.toHaveBeenCalled();
      expect(socket.leave).not.toHaveBeenCalled();
    });
  });
});
