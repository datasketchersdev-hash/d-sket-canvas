/**
 * POST /meeting/:sessionId/transcript-batch — unit tests (#1175)
 *
 * Covers:
 *   1. @Throttle({ global: { limit: 20, ttl: 60_000 } }) decorator metadata
 *   2. Owner check — throws ForbiddenException/NotFoundException for invalid access
 *   3. Successful batch: all transcripts added, no structuring triggered
 *   4. structuringRounds counted correctly when pipeline fires mid-batch
 *   5. Individual transcript errors are skipped (warn), fatal errors re-thrown
 *   6. Empty/whitespace text items skip buffer/structuring
 *   7. Non-fatal Redis errors don't break the batch
 *   8. durationMs is a non-negative number
 *   9. getSessionAsHost called before addTranscript
 */

import 'reflect-metadata';
import { ForbiddenException, NotFoundException } from '@nestjs/common';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { MeetingController } from '../meeting.controller';
import { MeetingService } from '../meeting.service';
import { TranscriptBufferService } from '../transcript-buffer.service';
import { MeetingDiagramService } from '../meeting-diagram.service';
import { MeetingTerminationService } from '../meeting-termination.service';
import { MeetingStructuringEventService } from '../meeting-structuring-event.service';
import { MeetingTemplateService } from '../meeting-template.service';
import { CanvasSTTProvider } from '../../../common/stt/providers/canvas-stt.provider';
import { WhisperProvider } from '../../../common/stt/providers/whisper.provider';
import { MeetingAudioSttQueueService } from '../meeting-audio-stt-queue.service';
import { Test } from '@nestjs/testing';

// ─── Constants ────────────────────────────────────────────────────────────────

const SESSION_ID = 'aaaaaaaa-0000-0000-0000-000000000001';
const USER_ID = 'bbbbbbbb-0000-0000-0000-000000000002';

// @Throttle({ global: { limit, ttl } }) stores metadata as 'THROTTLER:TTLglobal' etc.
const THROTTLE_TTL_KEY = 'THROTTLER:TTLglobal';
const THROTTLE_LIMIT_KEY = 'THROTTLER:LIMITglobal';

// ─── Factories ────────────────────────────────────────────────────────────────

function makeItem(
  overrides: Partial<{ text: string; startMs: number; endMs: number; speakerId?: string }> = {},
) {
  return { text: '안녕하세요 회의를 시작합니다', startMs: 0, endMs: 3000, ...overrides };
}

function makeBody(items = [makeItem()]) {
  return { transcripts: items };
}

function makeMeetingService(overrides: Record<string, jest.Mock> = {}) {
  return {
    getSessionAsHost: jest.fn().mockResolvedValue({ id: SESSION_ID, hostUserId: USER_ID }),
    addTranscript: jest.fn().mockResolvedValue({ id: 'tr-001' }),
    startSession: jest.fn(),
    pauseSession: jest.fn(),
    resumeSession: jest.fn(),
    endSession: jest.fn(),
    getMeetingHistory: jest.fn(),
    getDiagramSnapshot: jest.fn(),
    saveDiagramSnapshot: jest.fn(),
    searchTranscripts: jest.fn(),
    getSession: jest.fn(),
    getSessionsByCanvas: jest.fn(),
    ...overrides,
  };
}

function makeBufferService(overrides: Record<string, jest.Mock> = {}) {
  return {
    bufferForStructuring: jest.fn().mockResolvedValue(null),
    ...overrides,
  };
}

function makeDiagramService() {
  return { requireSessionAccess: jest.fn().mockResolvedValue(undefined), run: jest.fn().mockResolvedValue(undefined) };
}

async function buildController(
  meetingService: ReturnType<typeof makeMeetingService>,
  bufferService: ReturnType<typeof makeBufferService>,
  diagrams = makeDiagramService(),
): Promise<MeetingController> {
  const module = await Test.createTestingModule({
    controllers: [MeetingController],
    providers: [
      { provide: MeetingService, useValue: meetingService },
      { provide: TranscriptBufferService, useValue: bufferService },
      { provide: MeetingDiagramService, useValue: diagrams },
      {
        provide: MeetingTerminationService,
        useValue: { withTranscript: async (_sessionId: string, write: () => Promise<unknown>) => write() },
      },
      { provide: MeetingStructuringEventService, useValue: {} },
      { provide: MeetingTemplateService, useValue: {} },
      { provide: CanvasSTTProvider, useValue: { isAvailable: jest.fn(), transcribe: jest.fn() } },
      { provide: WhisperProvider, useValue: { isAvailable: jest.fn(), transcribe: jest.fn() } },
      { provide: MeetingAudioSttQueueService, useValue: {} },
      { provide: EventEmitter2, useValue: {} },
    ],
  }).compile();

  return module.get(MeetingController);
}

// ─── Tests ────────────────────────────────────────────────────────────────────

describe('POST /meeting/:sessionId/transcript-batch — #1175', () => {
  // ── 1. Rate-limit decorator ────────────────────────────────────────────────

  describe('@Throttle decorator metadata', () => {
    it('sets THROTTLER TTL metadata on batchReplayTranscripts (global:60s)', () => {
      const ttl = Reflect.getMetadata(
        THROTTLE_TTL_KEY,
        MeetingController.prototype.batchReplayTranscripts,
      );
      expect(ttl).toBe(60_000);
    });

    it('sets THROTTLER limit metadata on batchReplayTranscripts (global:20)', () => {
      const limit = Reflect.getMetadata(
        THROTTLE_LIMIT_KEY,
        MeetingController.prototype.batchReplayTranscripts,
      );
      expect(limit).toBe(20);
    });
  });

  // ── 2. Owner check ─────────────────────────────────────────────────────────

  describe('ownership validation', () => {
    it('throws ForbiddenException when user is not the host', async () => {
      const ms = makeMeetingService({
        getSessionAsHost: jest.fn().mockRejectedValue(new ForbiddenException('Only the host')),
      });
      const ctrl = await buildController(ms, makeBufferService());

      await expect(
        ctrl.batchReplayTranscripts(SESSION_ID, makeBody(), USER_ID),
      ).rejects.toBeInstanceOf(ForbiddenException);
    });

    it('throws NotFoundException when session does not exist', async () => {
      const ms = makeMeetingService({
        getSessionAsHost: jest.fn().mockRejectedValue(new NotFoundException('Session not found')),
      });
      const ctrl = await buildController(ms, makeBufferService());

      await expect(
        ctrl.batchReplayTranscripts(SESSION_ID, makeBody(), USER_ID),
      ).rejects.toBeInstanceOf(NotFoundException);
    });

    it('does not call addTranscript if getSessionAsHost rejects', async () => {
      const ms = makeMeetingService({
        getSessionAsHost: jest.fn().mockRejectedValue(new ForbiddenException()),
      });
      const ctrl = await buildController(ms, makeBufferService());

      await expect(ctrl.batchReplayTranscripts(SESSION_ID, makeBody(), USER_ID)).rejects.toThrow();
      expect(ms.addTranscript).not.toHaveBeenCalled();
    });
  });

  // ── 3. Successful batch — no structuring ──────────────────────────────────

  describe('successful batch (no structuring trigger)', () => {
    it('returns { added, structuringRounds: 0, durationMs } for a clean batch', async () => {
      const items = [
        makeItem({ startMs: 0 }),
        makeItem({ startMs: 3000 }),
        makeItem({ startMs: 6000 }),
      ];
      const ctrl = await buildController(makeMeetingService(), makeBufferService());

      const result = await ctrl.batchReplayTranscripts(SESSION_ID, makeBody(items), USER_ID);

      expect(result.added).toBe(3);
      expect(result.structuringRounds).toBe(0);
      expect(result.durationMs).toBeGreaterThanOrEqual(0);
    });

    it('calls addTranscript for each item in order', async () => {
      const items = [makeItem({ startMs: 100 }), makeItem({ startMs: 200 })];
      const ms = makeMeetingService();
      const ctrl = await buildController(ms, makeBufferService());

      await ctrl.batchReplayTranscripts(SESSION_ID, makeBody(items), USER_ID);

      expect(ms.addTranscript).toHaveBeenCalledTimes(2);
      expect(ms.addTranscript).toHaveBeenNthCalledWith(1, SESSION_ID, items[0]);
      expect(ms.addTranscript).toHaveBeenNthCalledWith(2, SESSION_ID, items[1]);
    });

    it('delegates buffering for each non-empty text item', async () => {
      const items = [
        makeItem({ text: 'hello', startMs: 0 }),
        makeItem({ text: 'world', startMs: 1000 }),
      ];
      const bs = makeBufferService();
      const ms = makeMeetingService();
      ms.addTranscript.mockResolvedValueOnce({ id: 'tr-001' }).mockResolvedValueOnce({ id: 'tr-002' });
      const ctrl = await buildController(ms, bs);

      await ctrl.batchReplayTranscripts(SESSION_ID, makeBody(items), USER_ID);

      expect(bs.bufferForStructuring).toHaveBeenCalledTimes(2);
      expect(bs.bufferForStructuring).toHaveBeenCalledWith(SESSION_ID, 'hello', undefined, 'tr-001');
      expect(bs.bufferForStructuring).toHaveBeenCalledWith(SESSION_ID, 'world', undefined, 'tr-002');
    });
  });

  // ── 4. structuringRounds count ────────────────────────────────────────────

  describe('structuringRounds counting', () => {
    it('counts each structuring pipeline trigger', async () => {
      const items = Array.from({ length: 5 }, (_, i) => makeItem({ startMs: i * 1000 }));
      let callIdx = 0;
      const bs = makeBufferService({
        bufferForStructuring: jest.fn().mockImplementation(async () => {
          return [null, { mindmapMode: true }, null, { mindmapMode: false }, null][callIdx++];
        }),
      });
      const ctrl = await buildController(makeMeetingService(), bs);

      const result = await ctrl.batchReplayTranscripts(SESSION_ID, makeBody(items), USER_ID);

      expect(result.added).toBe(5);
      expect(result.structuringRounds).toBe(2);
    });

    it('passes the mode resolved by the buffer to the diagram service', async () => {
      const bs = makeBufferService({ bufferForStructuring: jest.fn().mockResolvedValue({ mindmapMode: false }) });
      const diagrams = makeDiagramService();
      const ctrl = await buildController(makeMeetingService(), bs, diagrams);

      await ctrl.batchReplayTranscripts(SESSION_ID, makeBody([makeItem()]), USER_ID);

      expect(diagrams.run).toHaveBeenCalledWith(SESSION_ID, USER_ID, undefined, false);
    });
  });

  // ── 5. Error handling ─────────────────────────────────────────────────────

  describe('per-item error handling', () => {
    it('skips non-fatal addTranscript errors and continues batch', async () => {
      const items = [
        makeItem({ startMs: 0 }),
        makeItem({ startMs: 1000 }),
        makeItem({ startMs: 2000 }),
      ];
      const ms = makeMeetingService({
        addTranscript: jest
          .fn()
          .mockResolvedValueOnce({ id: 'tr-1' })
          .mockRejectedValueOnce(new Error('unique constraint'))
          .mockResolvedValueOnce({ id: 'tr-3' }),
      });
      const ctrl = await buildController(ms, makeBufferService());

      const result = await ctrl.batchReplayTranscripts(SESSION_ID, makeBody(items), USER_ID);

      expect(result.added).toBe(2);
      expect(ms.addTranscript).toHaveBeenCalledTimes(3);
    });

    it('re-throws NotFoundException from addTranscript (session gone mid-batch)', async () => {
      const items = [makeItem({ startMs: 0 }), makeItem({ startMs: 1000 })];
      const ms = makeMeetingService({
        addTranscript: jest
          .fn()
          .mockResolvedValueOnce({ id: 'tr-1' })
          .mockRejectedValueOnce(new NotFoundException('session gone')),
      });
      const ctrl = await buildController(ms, makeBufferService());

      await expect(
        ctrl.batchReplayTranscripts(SESSION_ID, makeBody(items), USER_ID),
      ).rejects.toBeInstanceOf(NotFoundException);
    });
  });

  // ── 6. Whitespace / empty text items ──────────────────────────────────────

  describe('empty text handling', () => {
    it('skips the buffer for whitespace-only text', async () => {
      const items = [makeItem({ text: '   ' })];
      const bs = makeBufferService();
      const ctrl = await buildController(makeMeetingService(), bs);

      const result = await ctrl.batchReplayTranscripts(SESSION_ID, makeBody(items), USER_ID);

      expect(result.added).toBe(1); // DB insert still counted
      expect(bs.bufferForStructuring).not.toHaveBeenCalled();
    });
  });

  // ── 7. Non-fatal Redis buffer errors ──────────────────────────────────────

  describe('non-fatal Redis errors', () => {
    it('continues the batch when buffering throws', async () => {
      const items = [makeItem({ startMs: 0 }), makeItem({ startMs: 1000 })];
      const bs = makeBufferService({
        bufferForStructuring: jest.fn().mockRejectedValue(new Error('Redis ECONNREFUSED')),
      });
      const ctrl = await buildController(makeMeetingService(), bs);

      const result = await ctrl.batchReplayTranscripts(SESSION_ID, makeBody(items), USER_ID);

      expect(result.added).toBe(2);
      expect(result.structuringRounds).toBe(0);
    });
  });

  // ── 8. durationMs ─────────────────────────────────────────────────────────

  describe('durationMs', () => {
    it('durationMs is a non-negative number', async () => {
      const ctrl = await buildController(makeMeetingService(), makeBufferService());

      const result = await ctrl.batchReplayTranscripts(SESSION_ID, makeBody(), USER_ID);

      expect(typeof result.durationMs).toBe('number');
      expect(result.durationMs).toBeGreaterThanOrEqual(0);
    });
  });

  // ── 9. getSessionAsHost called before addTranscript ───────────────────────

  describe('call ordering', () => {
    it('checks host and current write access before inserting transcripts', async () => {
      const ms = makeMeetingService();
      const ctrl = await buildController(ms, makeBufferService());

      await ctrl.batchReplayTranscripts(SESSION_ID, makeBody(), USER_ID);

      expect(ms.getSessionAsHost).toHaveBeenCalledWith(SESSION_ID, USER_ID);
      expect(ms.getSessionAsHost.mock.invocationCallOrder[0]).toBeLessThan(
        ms.addTranscript.mock.invocationCallOrder[0]!,
      );
    });
  });
});
