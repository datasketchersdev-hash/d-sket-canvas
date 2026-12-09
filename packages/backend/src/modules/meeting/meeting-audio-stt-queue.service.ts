import {
  BadRequestException, Injectable, Logger, OnModuleDestroy, OnModuleInit, Optional, ServiceUnavailableException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { Cron, CronExpression } from '@nestjs/schedule';
import { setTimeout as delay } from 'node:timers/promises';
import { v5 as uuidV5 } from 'uuid';
import { AudioDecodeError } from '../../common/stt/interfaces/audio-decode.error';
import type { STTResult } from '../../common/stt/interfaces/stt-provider.interface';
import { STTService } from '../../common/stt/stt.service';
import { MetricsService } from '../../common/metrics/metrics.service';
import type { MeetingAudioMetadata, MeetingAudioOutcome } from '../../entities/meeting-audio-job.entity';
import type { MeetingTranscript } from '../../entities/meeting-transcript.entity';
import { ServerEvents } from '../../gateways/dto/canvas-events.dto';
import { MeetingService } from './meeting.service';
import {
  MeetingAudioJobRepository, type MeetingAudioAcceptance, type MeetingAudioCapacity, type MeetingAudioClaim,
  type MeetingAudioInput,
} from './repositories/meeting-audio-job.repository';
import { isSilentPcm16Wav } from './stt/pcm-silence';
import { BetaService } from '../beta/beta.service';
import { BetaAudioDurationService } from '../beta/beta-audio-duration.service';

export interface AudioStatusPayload extends MeetingAudioMetadata {
  sessionId: string;
  event?: string | undefined;
  provider?: string | undefined;
  reason?: string | undefined;
  text?: string | undefined;
  durationMs?: number | undefined;
}

export interface CommittedMeetingAudioTranscript {
  sessionId: string;
  userId: string;
  transcript: MeetingTranscript;
}

const MIB = 1024 * 1024;
const MAX_CHUNK_BYTES = 10 * MIB;
const FAILED_AUDIO_CLEANUP_BATCH_SIZE = 500;

@Injectable()
export class MeetingAudioSttQueueService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(MeetingAudioSttQueueService.name);
  private readonly pollIntervalMs: number;
  private readonly processTimeoutMs: number;
  private readonly maxAttempts: number;
  private readonly baseBackoffMs: number;
  private readonly drainTimeoutMs: number;
  private readonly workers: number;
  private readonly leaseMs: number;
  private readonly capacity: MeetingAudioCapacity;
  private activeWorkers = 0;
  private stopping = false;
  private timer: NodeJS.Timeout | undefined;

  constructor(
    private readonly sttService: STTService,
    private readonly meetingService: MeetingService,
    private readonly eventEmitter: EventEmitter2,
    private readonly config: ConfigService,
    private readonly jobs: MeetingAudioJobRepository,
    private readonly metrics: MetricsService,
    @Optional() private readonly beta?: BetaService,
    @Optional() private readonly betaAudio?: BetaAudioDurationService,
  ) {
    this.pollIntervalMs = this.readInt('MEETING_AUDIO_QUEUE_POLL_INTERVAL_MS', 250, 25);
    this.processTimeoutMs = this.readInt('MEETING_AUDIO_PROCESS_TIMEOUT_MS', 120_000, 1_000);
    this.maxAttempts = this.readInt('MEETING_AUDIO_STT_MAX_RETRIES', 3, 1);
    this.baseBackoffMs = this.readInt('MEETING_AUDIO_STT_RETRY_BASE_MS', 250, 100);
    this.drainTimeoutMs = this.readInt('MEETING_AUDIO_QUEUE_DRAIN_TIMEOUT_MS', 15_000, 1);
    this.workers = Math.min(8, this.readInt('MEETING_AUDIO_QUEUE_WORKERS', 2, 1));
    this.leaseMs = this.readInt('MEETING_AUDIO_QUEUE_LEASE_MS', 30_000, 1_000);
    const maxJobs = this.readInt('MEETING_AUDIO_QUEUE_MAX_SIZE', 500, 1);
    const bytes = this.readInt('MEETING_AUDIO_QUEUE_MAX_BYTES', 64 * MIB, 2_000);
    this.capacity = {
      jobs: maxJobs,
      bytes,
      roomJobs: Math.min(maxJobs, this.readInt('MEETING_AUDIO_QUEUE_MAX_ROOM_SIZE', Math.ceil(maxJobs / 4), 1)),
      roomBytes: Math.min(bytes, this.readInt('MEETING_AUDIO_QUEUE_MAX_ROOM_BYTES', 24 * MIB, 2_000)),
      hostJobs: Math.min(maxJobs, this.readInt('MEETING_AUDIO_QUEUE_MAX_HOST_SIZE', Math.ceil(maxJobs / 2), 1)),
      hostBytes: Math.min(bytes, this.readInt('MEETING_AUDIO_QUEUE_MAX_HOST_BYTES', Math.ceil(bytes / 2), 1)),
    };
  }

  private readInt(key: string, fallback: number, minimum: number): number {
    const raw = this.config.get<string | number>(key);
    const value = raw === undefined || raw === '' ? fallback : Number(raw);
    return Number.isSafeInteger(value) && value >= minimum ? value : fallback;
  }

  onModuleInit(): void {
    this.timer = setInterval(() => void this.processDueJobs(), this.pollIntervalMs).unref();
    void this.processDueJobs();
  }

  onModuleDestroy(): void {
    this.stopping = true;
    if (this.timer) clearInterval(this.timer);
  }

  @Cron(CronExpression.EVERY_HOUR, { name: 'meeting-failed-audio-retention', waitForCompletion: true })
  async discardExpiredFailedAudio(): Promise<void> {
    if (!this.stopping) await this.jobs.discardExpiredFailedAudio(FAILED_AUDIO_CLEANUP_BATCH_SIZE);
  }

  async enqueue(input: MeetingAudioInput): Promise<MeetingAudioAcceptance> {
    if (!input.audioBuffer?.length) throw new BadRequestException('audio 파일이 필요합니다.');
    if (input.audioBuffer.byteLength > MAX_CHUNK_BYTES) throw new BadRequestException('audio 파일 크기 초과');
    const { chunkSeq } = input.meta;
    if (chunkSeq !== undefined && (!Number.isSafeInteger(chunkSeq) || chunkSeq < 0)) {
      throw new BadRequestException('Invalid audio chunk sequence');
    }

    const started = performance.now();
    let betaDurationMs: number | undefined;
    if (this.beta?.enabled) {
      if (!this.betaAudio) throw new ServiceUnavailableException('Audio inspection is unavailable');
      betaDurationMs = await this.betaAudio.durationMs(input.audioBuffer);
    }
    const result = await this.jobs.accept({ ...input, language: input.language.slice(0, 35), betaDurationMs }, this.capacity);
    this.metrics.recordMeetingAudioDuration('admission', (performance.now() - started) / 1_000);
    this.metrics.recordMeetingAudioAdmission(result.reason ?? result.status);
    const status = { ...input.meta, mimeType: input.meta.mimeType ?? input.audioMimeType, sessionId: input.sessionId };
    if (result.status === 'queued') {
      this.emitStatus({ ...status, event: ServerEvents.MEETING_STT_QUEUED, durationMs: 0 });
      void this.processDueJobs();
    } else if (result.status === 'skipped') {
      this.emitStatus({ ...status, event: ServerEvents.MEETING_STT_EMPTY, reason: result.reason, durationMs: 0 });
    } else if (result.reason === 'out_of_order_or_stale_chunk') {
      this.emitStatus({ ...status, event: ServerEvents.MEETING_STT_FAILED, reason: result.reason, durationMs: 0 });
    }
    return result;
  }

  async drainSession(sessionId: string): Promise<void> {
    const deadline = performance.now() + this.drainTimeoutMs;
    for (;;) {
      const { pending, failed } = await this.jobs.progress(sessionId);
      if (pending === 0) {
        if (failed > 0) throw new ServiceUnavailableException('Meeting audio could not be saved. Try ending the meeting again.');
        return;
      }
      const remaining = deadline - performance.now();
      if (remaining <= 0) throw new ServiceUnavailableException('Meeting audio is still processing');
      void this.processDueJobs();
      // Other instances can complete these jobs, so wait on the shared store.
      await delay(Math.min(remaining, this.pollIntervalMs));
    }
  }

  async processDueJobs(): Promise<void> {
    const started: Promise<void>[] = [];
    while (!this.stopping && this.activeWorkers < this.workers) {
      this.activeWorkers += 1;
      started.push(this.runWorker().finally(() => { this.activeWorkers -= 1; }));
    }
    await Promise.all(started);
  }

  private async runWorker(): Promise<void> {
    const deadline = performance.now() + this.processTimeoutMs;
    try {
      while (!this.stopping && performance.now() < deadline) {
        const job = await this.jobs.claim(this.workers, this.leaseMs);
        if (!job) return;
        await this.processJob(job);
      }
    } catch (error) {
      if (!this.stopping) this.logger.warn(`Could not process meeting audio: ${String(error)}`);
    }
  }

  private async processJob(job: MeetingAudioClaim): Promise<void> {
    const status = { ...job.meta, sessionId: job.sessionId };
    const started = performance.now();
    const ageAtClaim = Math.max(0, Date.now() - job.createdAt.getTime());
    this.metrics.recordMeetingAudioDuration('queue_age_at_claim', ageAtClaim / 1_000);
    let phase = 'stt_failed';
    let renewing = false;
    const heartbeat = setInterval(() => {
      if (this.stopping || renewing) return;
      renewing = true;
      void this.jobs.renew(job, this.leaseMs)
        .catch(error => this.logger.warn(`Could not renew audio job ${job.id}: ${String(error)}`))
        .finally(() => { renewing = false; });
    }, Math.max(100, Math.floor(this.leaseMs / 3))).unref();

    this.emitStatus({ ...status, event: ServerEvents.MEETING_STT_PROCESSING });
    try {
      let outcome = job.outcome;
      if (!outcome) {
        if (!job.audioBuffer) throw new Error('Stored audio bytes are missing');
        if (isSilentPcm16Wav(job.audioBuffer)) {
          phase = 'audio_finish_failed';
          if (!this.stopping && await this.jobs.finish(job, false)) {
            this.metrics.recordMeetingAudioDuration('completion_age', (ageAtClaim + performance.now() - started) / 1_000);
            this.emitStatus({ ...status, event: ServerEvents.MEETING_STT_EMPTY, reason: 'silence', durationMs: 0 });
          }
          return;
        }
        const result = await this.sttService.transcribeWithHint(job.meta.providerHint, job.audioBuffer, job.language);
        outcome = this.normalizeResult(job, result);
        if (this.stopping || !(await this.jobs.checkpoint(job, outcome))) return;
        job.audioBuffer = null;
      }

      const transcriptText = /[\p{L}\p{N}]/u.test(outcome.transcriptText) ? outcome.transcriptText : '';
      const mic = job.meta.microphoneOwnerName;
      const named = job.meta.recordingSpeaker;
      const turns = outcome.turns ?? [{
        text: transcriptText, startMs: outcome.startMs, endMs: outcome.endMs, confidence: outcome.confidence,
        speakerId: named ? `named:${job.userId}:${named}` : mic ? `mic:${job.userId}:${job.sourceId}` : null,
        speakerName: named || (mic ? (job.language === 'ko' ? `${mic} 마이크` : `${mic} (mic)`).slice(0, 100) : null),
      }];
      for (const [index, turn] of turns.entries()) {
        if (!/[\p{L}\p{N}]/u.test(turn.text)) continue;
        phase = 'transcript_save_failed';
        if (this.stopping || !(await this.jobs.renew(job, this.leaseMs))) return;
        const transcript = await this.meetingService.addTranscript(job.sessionId, {
          ...turn, speakerColor: null, isStructured: false,
        }, index === 0 ? job.id : uuidV5(`${job.id}:${index}`, uuidV5.URL));
        phase = 'transcript_delivery_failed';
        if (this.stopping || !(await this.jobs.renew(job, this.leaseMs))) return;
        const committed: CommittedMeetingAudioTranscript = { sessionId: job.sessionId, userId: job.userId, transcript };
        await this.eventEmitter.emitAsync('meeting.audio.transcript.committed', committed);
      }

      if (this.stopping || !(await this.jobs.finish(job))) return;
      this.metrics.recordMeetingAudioDuration('completion_age', (ageAtClaim + performance.now() - started) / 1_000);
      this.emitStatus({
        ...status,
        ...(transcriptText
          ? { event: ServerEvents.MEETING_TRANSCRIPT_FINAL, text: transcriptText, provider: outcome.provider }
          : { event: ServerEvents.MEETING_STT_EMPTY, reason: 'no_text' }),
        durationMs: outcome.durationMs,
      });
    } catch (error) {
      if (this.stopping) return;
      const reason = error instanceof Error ? error.message : String(error);
      const decode = error instanceof AudioDecodeError;
      const retry = !decode && job.attempts + 1 < this.maxAttempts;
      const backoff = retry ? Math.min(30_000, this.baseBackoffMs * 2 ** job.attempts) : undefined;
      const failure = `${decode ? 'audio_decode_error' : phase}:${reason}`;
      if (!(await this.jobs.fail(job, failure, backoff))) return;
      this.emitStatus({
        ...status, event: ServerEvents.MEETING_STT_FAILED,
        reason: retry ? `${failure} (retry ${job.attempts + 1}/${this.maxAttempts})` : failure,
        durationMs: Math.max(0, Date.now() - job.createdAt.getTime()),
      });
    } finally {
      clearInterval(heartbeat);
      this.metrics.recordMeetingAudioDuration('worker_attempt', (performance.now() - started) / 1_000);
    }
  }

  private normalizeResult(job: MeetingAudioClaim, result: STTResult & { provider: string }): MeetingAudioOutcome {
    const segments = result.segments ?? [];
    const base = job.meta.clientCapturedAt ?? job.createdAt.getTime();
    const startMs = Math.round(base + (segments[0]?.start ?? 0) * 1_000);
    const endMs = Math.max(startMs, Math.round(base + (segments.at(-1)?.end ?? 0) * 1_000));
    const confidences = segments.map(segment => segment.confidence)
      .filter((value): value is number => typeof value === 'number' && Number.isFinite(value) && value >= 0 && value <= 1);
    return {
      transcriptText: result.text?.trim() ?? '', startMs, endMs, durationMs: endMs - startMs, provider: result.provider,
      ...(segments.some(segment => (segment.speakerTag ?? 0) > 0) ? {
        turns: segments.map(segment => {
          const tag = segment.speakerTag;
          const tagged = typeof tag === 'number' && tag > 0;
          const name = tagged ? result.diarization?.speakerNames?.[tag] : undefined;
          // Anonymous provider tags are local to one transcription request.
          return {
            text: segment.text.trim(), startMs: Math.round(base + segment.start * 1000),
            endMs: Math.round(base + segment.end * 1000), confidence: segment.confidence,
            speakerId: tagged ? `segment:${job.id}:${tag}` : null,
            speakerName: tagged ? (name || (job.language === 'ko' ? `화자 ${tag}` : `Speaker ${tag}`)).slice(0, 100) : null,
          };
        }),
      } : {}),
      ...(confidences.length ? { confidence: confidences.reduce((sum, value) => sum + value, 0) / confidences.length } : {}),
    };
  }

  private emitStatus(payload: AudioStatusPayload): void {
    try {
      this.eventEmitter.emit('meeting.audio.status', payload);
    } catch (error) {
      this.logger.warn(`Could not publish meeting audio status ${payload.event}: ${String(error)}`);
    }
  }
}
