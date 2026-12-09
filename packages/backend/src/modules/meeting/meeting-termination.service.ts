import { ConflictException, Injectable, Logger, OnModuleDestroy, OnModuleInit, ServiceUnavailableException } from '@nestjs/common';
import { setTimeout as delay } from 'node:timers/promises';
import { MeetingSession, MeetingStatus } from '../../entities/meeting-session.entity';
import { MeetingAgendaService } from './meeting-agenda.service';
import { MeetingAudioSttQueueService } from './meeting-audio-stt-queue.service';
import { MeetingDiagramService } from './meeting-diagram.service';
import { MeetingService } from './meeting.service';
import { MeetingAudioJobRepository } from './repositories/meeting-audio-job.repository';

const CLOSE_LEASE_MS = 60_000;
const CLOSE_WAIT_MS = 75_000;
const CLOSE_POLL_MS = 250;
const RECOVERY_POLL_MS = 5_000;
const RECOVERY_BATCH = 4;

@Injectable()
export class MeetingTerminationService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(MeetingTerminationService.name);
  private readonly closing = new Map<string, Promise<MeetingSession>>();
  private readonly transcriptWrites = new Map<string, Set<Promise<unknown>>>();
  private recoveryTimer?: NodeJS.Timeout;
  private recoveryRunning = false;
  private stopping = false;

  constructor(
    private readonly meetings: MeetingService,
    private readonly audio: MeetingAudioSttQueueService,
    private readonly diagrams: MeetingDiagramService,
    private readonly jobs: MeetingAudioJobRepository,
    private readonly agenda: MeetingAgendaService,
  ) {}

  onModuleInit(): void {
    this.recoveryTimer = setInterval(() => void this.recoverExpired(), RECOVERY_POLL_MS).unref();
  }

  onModuleDestroy(): void {
    this.stopping = true;
    clearInterval(this.recoveryTimer);
  }

  async withTranscript<T>(sessionId: string, write: () => Promise<T>): Promise<T> {
    if (this.closing.has(sessionId)) throw new ConflictException('Meeting is finishing');
    const writes = this.transcriptWrites.get(sessionId) ?? new Set<Promise<unknown>>();
    this.transcriptWrites.set(sessionId, writes);
    const pending = Promise.resolve().then(write);
    writes.add(pending);
    try {
      return await pending;
    } finally {
      writes.delete(pending);
      if (writes.size === 0) this.transcriptWrites.delete(sessionId);
    }
  }

  async end(
    sessionId: string,
    userId: string,
    onSummary?: (summary: MeetingSession['summary']) => void,
    byokApiKey?: string,
  ): Promise<MeetingSession> {
    const session = await this.meetings.getSessionAsHost(sessionId, userId);
    const inProgress = this.closing.get(sessionId);
    if (inProgress) return inProgress;
    if (session.status === MeetingStatus.ENDED) return session;

    const ending = this.finish(session, userId, onSummary, byokApiKey);
    this.closing.set(sessionId, ending);
    try {
      return await ending;
    } finally {
      this.closing.delete(sessionId);
    }
  }

  private async finish(
    session: MeetingSession,
    userId: string,
    onSummary?: (summary: MeetingSession['summary']) => void,
    byokApiKey?: string,
  ): Promise<MeetingSession> {
    const sessionId = session.id;
    const agendaMode = session.options?.agendaMode === true;
    // Complete any REST/WS write already admitted on this process before sealing intake.
    await Promise.allSettled(this.transcriptWrites.get(sessionId) ?? []);
    const deadline = performance.now() + CLOSE_WAIT_MS;
    for (;;) {
      const token = await this.jobs.claimDrain(sessionId, userId, CLOSE_LEASE_MS);
      if (token) return this.finishOwned(sessionId, userId, token, agendaMode, onSummary, byokApiKey);

      const current = await this.meetings.getSession(sessionId);
      if (current.status === MeetingStatus.ENDED) return current;
      const remaining = deadline - performance.now();
      if (this.stopping || remaining <= 0) {
        throw new ServiceUnavailableException('Meeting is still finishing. Try again shortly.');
      }
      await delay(Math.min(remaining, CLOSE_POLL_MS));
    }
  }

  private async finishOwned(
    sessionId: string,
    userId: string,
    token: string,
    agendaMode: boolean,
    onSummary?: (summary: MeetingSession['summary']) => void,
    byokApiKey?: string,
  ): Promise<MeetingSession> {
    let renewing = false;
    const heartbeat = setInterval(() => {
      if (this.stopping || renewing) return;
      renewing = true;
      void this.jobs.renewDrain(sessionId, token, CLOSE_LEASE_MS)
        .catch(error => this.logger.warn(`Could not renew meeting close ${sessionId}: ${String(error)}`))
        .finally(() => { renewing = false; });
    }, CLOSE_LEASE_MS / 4).unref();

    try {
      await this.audio.drainSession(sessionId);
      if (!agendaMode) {
        if (!await this.jobs.renewDrain(sessionId, token, CLOSE_LEASE_MS)) {
          throw new ConflictException('Meeting close ownership changed');
        }
        await this.diagrams.finish(sessionId, userId);
      }
      const ended = await this.meetings.endSession(sessionId, userId, onSummary, byokApiKey, token);
      if (agendaMode) this.agenda.schedule(sessionId);
      return ended;
    } catch (error) {
      const current = await this.meetings.getSession(sessionId).catch(() => null);
      if (current?.status === MeetingStatus.ENDED) {
        if (agendaMode) this.agenda.schedule(sessionId);
        return current;
      }
      try {
        if (!agendaMode && await this.jobs.renewDrain(sessionId, token, CLOSE_LEASE_MS)) {
          await this.diagrams.cancelFinish(sessionId);
        }
      } catch (cause) {
        this.logger.warn(`Could not clear finish state for ${sessionId}: ${String(cause)}`);
      }
      await this.jobs.releaseDrain(sessionId, token).catch(cause => {
        this.logger.warn(`Could not release meeting close ${sessionId}: ${String(cause)}`);
      });
      throw error;
    } finally {
      clearInterval(heartbeat);
    }
  }

  private async recoverExpired(): Promise<void> {
    if (this.recoveryRunning || this.stopping) return;
    this.recoveryRunning = true;
    try {
      const sessions = await this.jobs.findExpiredDrains(RECOVERY_BATCH);
      await Promise.all(sessions.map(async ({ id, hostUserId }) => {
        if (this.stopping || this.closing.has(id)) return;
        try {
          await this.end(id, hostUserId);
        } catch (error) {
          this.logger.warn(`Could not recover meeting close ${id}: ${String(error)}`);
        }
      }));
    } catch (error) {
      this.logger.warn(`Could not find expired meeting closes: ${String(error)}`);
    } finally {
      this.recoveryRunning = false;
    }
  }
}
