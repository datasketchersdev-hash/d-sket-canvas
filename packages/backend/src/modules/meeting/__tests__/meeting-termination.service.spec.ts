import { ConflictException, ForbiddenException, ServiceUnavailableException } from '@nestjs/common';
import { MeetingStatus } from '../../../entities/meeting-session.entity';
import type { MeetingAgendaService } from '../meeting-agenda.service';
import type { MeetingAudioSttQueueService } from '../meeting-audio-stt-queue.service';
import type { MeetingDiagramService } from '../meeting-diagram.service';
import { MeetingTerminationService } from '../meeting-termination.service';
import type { MeetingService } from '../meeting.service';
import type { MeetingAudioJobRepository } from '../repositories/meeting-audio-job.repository';

const sessionId = 'meeting-1';
const userId = 'host-1';
const token = 'closing-token';
const active = { id: sessionId, status: MeetingStatus.ACTIVE };
const ended = { id: sessionId, status: MeetingStatus.ENDED };

function gate() {
  let open!: () => void;
  const pending = new Promise<void>(resolve => { open = resolve; });
  return { pending, open };
}

function setup() {
  let session = active;
  const meetings = {
    getSession: jest.fn(async () => session),
    getSessionAsHost: jest.fn(async (_sessionId: string, actor: string) => {
      if (actor !== userId) throw new ForbiddenException();
      return session;
    }),
    endSession: jest.fn(async () => {
      session = ended;
      return session;
    }),
  };
  const audio = {
    drainSession: jest.fn().mockResolvedValue(undefined),
  };
  const jobs = {
    claimDrain: jest.fn().mockResolvedValue(token),
    renewDrain: jest.fn().mockResolvedValue(true),
    releaseDrain: jest.fn().mockResolvedValue(true),
    findExpiredDrains: jest.fn().mockResolvedValue([]),
  };
  const agenda = { schedule: jest.fn() };
  const diagrams = {
    finish: jest.fn().mockResolvedValue(undefined),
    cancelFinish: jest.fn().mockResolvedValue(undefined),
  };
  const makeService = () => new MeetingTerminationService(
    meetings as unknown as MeetingService,
    audio as unknown as MeetingAudioSttQueueService,
    diagrams as unknown as MeetingDiagramService,
    jobs as unknown as MeetingAudioJobRepository,
    agenda as unknown as MeetingAgendaService,
  );
  return { service: makeService(), makeService, meetings, audio, diagrams, jobs, agenda };
}

describe('MeetingTerminationService', () => {
  it('ends an agenda meeting after saving audio without waiting for a model or legacy graph', async () => {
    const { service, meetings, audio, diagrams, agenda } = setup();
    const agendaMeeting = { ...active, options: { agendaMode: true } };
    meetings.getSessionAsHost.mockResolvedValueOnce(agendaMeeting);
    diagrams.finish.mockRejectedValueOnce(new Error('Model unavailable'));

    await expect(service.end(sessionId, userId)).resolves.toBe(ended);
    expect(audio.drainSession).toHaveBeenCalledWith(sessionId);
    expect(diagrams.finish).not.toHaveBeenCalled();
    expect(meetings.endSession).toHaveBeenCalledTimes(1);
    expect(agenda.schedule).toHaveBeenCalledWith(sessionId);
  });

  it('waits for accepted direct text, queued audio, and the final diagram before closing in the DB', async () => {
    const { service, meetings, audio, diagrams, jobs } = setup();
    const direct = gate();
    const audioStarted = gate();
    const audioPersisted = gate();
    const diagramStarted = gate();
    const diagramCommitted = gate();
    const order: string[] = [];

    const write = service.withTranscript(sessionId, async () => {
      await direct.pending;
      order.push('direct transcript saved');
    });
    jobs.claimDrain.mockImplementationOnce(async () => {
      order.push('audio admission closed');
      return token;
    });
    audio.drainSession.mockImplementationOnce(async () => {
      audioStarted.open();
      await audioPersisted.pending;
      order.push('audio transcript saved');
    });
    diagrams.finish.mockImplementationOnce(async () => {
      diagramStarted.open();
      await diagramCommitted.pending;
      order.push('diagram committed');
    });
    const summary = jest.fn();
    const ending = service.end(sessionId, userId, summary, 'qa-key');
    await Promise.resolve();
    expect(jobs.claimDrain).not.toHaveBeenCalled();
    expect(audio.drainSession).not.toHaveBeenCalled();
    await expect(service.withTranscript(sessionId, async () => null)).rejects.toThrow(ConflictException);
    await expect(service.withTranscript('other-meeting', async () => 'saved')).resolves.toBe('saved');

    direct.open();
    await write;
    await audioStarted.pending;
    expect(diagrams.finish).not.toHaveBeenCalled();
    audioPersisted.open();
    await diagramStarted.pending;
    expect(meetings.endSession).not.toHaveBeenCalled();
    diagramCommitted.open();

    await expect(ending).resolves.toBe(ended);
    expect(order).toEqual([
      'direct transcript saved', 'audio admission closed', 'audio transcript saved', 'diagram committed',
    ]);
    expect(meetings.endSession).toHaveBeenCalledWith(sessionId, userId, summary, 'qa-key', token);
    expect(jobs.releaseDrain).not.toHaveBeenCalled();
    expect(diagrams.cancelFinish).not.toHaveBeenCalled();
  });

  it('coalesces concurrent endings after authorizing each caller', async () => {
    const { service, meetings, audio, diagrams, jobs } = setup();
    const started = gate();
    const drained = gate();
    audio.drainSession.mockImplementationOnce(() => {
      started.open();
      return drained.pending;
    });

    const first = service.end(sessionId, userId);
    await started.pending;
    const second = service.end(sessionId, userId);
    await expect(service.end(sessionId, 'viewer')).rejects.toThrow(ForbiddenException);
    drained.open();

    await expect(Promise.all([first, second])).resolves.toEqual([ended, ended]);
    expect(meetings.getSessionAsHost).toHaveBeenCalledWith(sessionId, 'viewer');
    expect(jobs.claimDrain).toHaveBeenCalledTimes(1);
    expect(diagrams.finish).toHaveBeenCalledTimes(1);
    expect(meetings.endSession).toHaveBeenCalledTimes(1);
    expect(jobs.releaseDrain).not.toHaveBeenCalled();
  });

  it('returns the same ended session to a request handled by another process', async () => {
    const { service, makeService, meetings, audio, jobs } = setup();
    const started = gate();
    const drained = gate();
    audio.drainSession.mockImplementationOnce(async () => {
      started.open();
      await drained.pending;
    });
    jobs.claimDrain.mockResolvedValueOnce(token).mockResolvedValue(null);

    const first = service.end(sessionId, userId);
    await started.pending;
    const second = makeService().end(sessionId, userId);
    drained.open();
    await expect(Promise.all([first, second])).resolves.toEqual([ended, ended]);
    expect(audio.drainSession).toHaveBeenCalledTimes(1);
    expect(meetings.endSession).toHaveBeenCalledTimes(1);
  });

  it('resumes expired closes in a new process', async () => {
    const { service, meetings, jobs } = setup();
    jobs.findExpiredDrains.mockResolvedValueOnce([{ id: sessionId, hostUserId: userId }]);
    jest.useFakeTimers();
    try {
      service.onModuleInit();
      await jest.advanceTimersByTimeAsync(5_000);
      expect(jobs.claimDrain).toHaveBeenCalledWith(sessionId, userId, 60_000);
      expect(meetings.endSession).toHaveBeenCalledWith(sessionId, userId, undefined, undefined, token);
    } finally {
      service.onModuleDestroy();
      jest.useRealTimers();
    }
  });

  it('reopens audio and allows a new write if audio cannot finish while the meeting is active', async () => {
    const { service, meetings, audio, diagrams, jobs } = setup();
    const timeout = new ServiceUnavailableException('Meeting audio is still processing');
    audio.drainSession.mockRejectedValueOnce(timeout);

    await expect(service.end(sessionId, userId)).rejects.toBe(timeout);
    expect(jobs.releaseDrain).toHaveBeenCalledWith(sessionId, token);
    expect(diagrams.finish).not.toHaveBeenCalled();
    expect(diagrams.cancelFinish).toHaveBeenCalledWith(sessionId);
    expect(meetings.endSession).not.toHaveBeenCalled();
    await expect(service.withTranscript(sessionId, async () => 'saved')).resolves.toBe('saved');
    await expect(service.end(sessionId, userId)).resolves.toBe(ended);
  });

  it('clears the final-diagram gate and reopens a still-active meeting if the DB close fails', async () => {
    const { service, meetings, diagrams, jobs } = setup();
    const failure = new Error('database unavailable');
    meetings.endSession.mockRejectedValueOnce(failure);

    await expect(service.end(sessionId, userId)).rejects.toBe(failure);

    expect(diagrams.finish).toHaveBeenCalledWith(sessionId, userId);
    expect(diagrams.cancelFinish).toHaveBeenCalledWith(sessionId);
    expect(jobs.releaseDrain).toHaveBeenCalledWith(sessionId, token);
  });

  it('keeps admission closed when a failed close response has already committed the ended status', async () => {
    const { service, meetings, diagrams, jobs } = setup();
    meetings.endSession.mockRejectedValueOnce(new Error('response interrupted'));
    meetings.getSession.mockResolvedValueOnce(ended);

    await expect(service.end(sessionId, userId)).resolves.toBe(ended);

    expect(jobs.releaseDrain).not.toHaveBeenCalled();
    expect(diagrams.cancelFinish).not.toHaveBeenCalled();
  });

  it('returns an already ended session without repeating the drain or graph work', async () => {
    const { service, meetings, diagrams, jobs } = setup();
    meetings.getSessionAsHost.mockResolvedValueOnce(ended);

    await expect(service.end(sessionId, userId)).resolves.toBe(ended);

    expect(jobs.claimDrain).not.toHaveBeenCalled();
    expect(diagrams.finish).not.toHaveBeenCalled();
    expect(meetings.endSession).not.toHaveBeenCalled();
  });
});
