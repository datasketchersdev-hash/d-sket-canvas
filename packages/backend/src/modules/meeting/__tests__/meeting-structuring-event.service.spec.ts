import { NotFoundException } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { MeetingStructuringEvent } from '../../../entities/meeting-structuring-event.entity';
import { MeetingStructuringEventService } from '../meeting-structuring-event.service';
import { MEETING_SESSION_REPOSITORY, MEETING_STRUCTURING_EVENT_REPOSITORY } from '../repositories';

describe('MeetingStructuringEventService.listEvents', () => {
  const sessionId = 'session-1';
  const createdAt = new Date('2026-01-01T00:00:00.000Z');
  const result = {
    detectedStrategy: 'decision-tree',
    additions: [],
    modifications: [],
    removals: [],
  };
  const findSession = jest.fn();
  const findEvents = jest.fn();
  let service: MeetingStructuringEventService;

  beforeEach(async () => {
    jest.resetAllMocks();
    const module = await Test.createTestingModule({
      providers: [
        MeetingStructuringEventService,
        { provide: MEETING_SESSION_REPOSITORY, useValue: { findOne: findSession } },
        { provide: MEETING_STRUCTURING_EVENT_REPOSITORY, useValue: { findAll: findEvents } },
      ],
    }).compile();
    service = module.get(MeetingStructuringEventService);
  });

  it('returns legacy and committed events in run order without exposing the submission hash', async () => {
    const legacy = Object.assign(new MeetingStructuringEvent(), {
      id: 'event-1', sessionId, runIndex: 0, createdAt, result,
    });
    const committed = Object.assign(new MeetingStructuringEvent(), {
      id: 'event-2', sessionId, runIndex: 1, createdAt,
      result: { ...result, canvasVersion: 7, submissionHash: 'internal-key' },
    });
    findSession.mockResolvedValue({ id: sessionId });
    findEvents.mockResolvedValue([legacy, committed]);

    await expect(service.listEvents(sessionId, 'user-1')).resolves.toEqual([
      { id: 'event-1', sessionId, runIndex: 0, createdAt: createdAt.toISOString(), result },
      { id: 'event-2', sessionId, runIndex: 1, createdAt: createdAt.toISOString(), result, canvasVersion: 7 },
    ]);
    expect(findEvents).toHaveBeenCalledWith({ where: { sessionId }, order: { runIndex: 'ASC' } });
    expect(committed.result.submissionHash).toBe('internal-key');
  });

  it('rejects missing sessions before querying events', async () => {
    findSession.mockResolvedValue(null);

    await expect(service.listEvents(sessionId, 'user-1')).rejects.toThrow(NotFoundException);
    expect(findSession).toHaveBeenCalledWith({ where: { id: sessionId } });
    expect(findEvents).not.toHaveBeenCalled();
  });
});
