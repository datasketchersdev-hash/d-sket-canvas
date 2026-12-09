import { BadRequestException, ServiceUnavailableException } from '@nestjs/common';
import type { ConfigService } from '@nestjs/config';
import type { EventEmitter2 } from '@nestjs/event-emitter';
import type { MetricsService } from '../../../common/metrics/metrics.service';
import type { STTService } from '../../../common/stt/stt.service';
import { AudioDecodeError } from '../../../common/stt/interfaces/audio-decode.error';
import { MeetingAudioSttQueueService } from '../meeting-audio-stt-queue.service';
import type { MeetingService } from '../meeting.service';
import type { MeetingAudioClaim, MeetingAudioInput, MeetingAudioJobRepository } from '../repositories/meeting-audio-job.repository';

const sessionId = 'session-a';
const userId = 'user-a';
const transcript = { id: 'audio-1', sessionId, text: '첫 번째 발화', startMs: 0, endMs: 2_000 };
const sttResult = {
  text: ' 첫 번째 발화 ', language: 'ko', provider: 'canvas-stt',
  segments: [{ start: 0, end: 2, text: '첫 번째 발화', confidence: 0.9 }],
};
const sample = {
  sessionId, userId, language: 'ko', audioBuffer: Buffer.alloc(3_000),
  meta: { chunkSeq: 1, sourceId: 'tab-a', providerHint: 'whisper-rest', clientCapturedAt: 1_700_000_000_000 },
} satisfies MeetingAudioInput;

function claim(overrides: Partial<MeetingAudioClaim> = {}): MeetingAudioClaim {
  return {
    ...sample, id: 'audio-1', session: {} as MeetingAudioClaim['session'],
    sourceId: sample.meta.sourceId, chunkSeq: '1', queueOrder: '1', audioBytes: sample.audioBuffer.length,
    status: 'processing', attempts: 0, nextAttemptAt: new Date(), leaseToken: 'lease-1', leaseUntil: new Date(),
    outcome: null, lastError: null, createdAt: new Date(sample.meta.clientCapturedAt), ...overrides,
  };
}

function pcm16Wav(level: number, withMetadata = false): Buffer {
  const sampleBytes = 3000;
  const dataHeader = withMetadata ? 48 : 36;
  const audio = Buffer.alloc(dataHeader + 8 + sampleBytes);
  audio.write('RIFF', 0);
  audio.writeUInt32LE(audio.length - 8, 4);
  audio.write('WAVEfmt ', 8);
  audio.writeUInt32LE(16, 16);
  audio.writeUInt16LE(1, 20);
  audio.writeUInt16LE(1, 22);
  audio.writeUInt32LE(16_000, 24);
  audio.writeUInt32LE(32_000, 28);
  audio.writeUInt16LE(2, 32);
  audio.writeUInt16LE(16, 34);
  if (withMetadata) {
    audio.write('JUNK', 36);
    audio.writeUInt32LE(3, 40);
    audio.write('abc', 44);
  }
  audio.write('data', dataHeader);
  audio.writeUInt32LE(sampleBytes, dataHeader + 4);
  for (let offset = dataHeader + 8; offset < audio.length; offset += 2) audio.writeInt16LE(level, offset);
  return audio;
}

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>(done => { resolve = done; });
  return { promise, resolve };
}

function setup(config: Record<string, number> = {}) {
  const stt = { transcribeWithHint: jest.fn().mockResolvedValue(sttResult) };
  const meetings = { addTranscript: jest.fn().mockResolvedValue(transcript) };
  const events = { emit: jest.fn(), emitAsync: jest.fn().mockResolvedValue([]) };
  const metrics = { recordMeetingAudioDuration: jest.fn(), recordMeetingAudioAdmission: jest.fn() };
  const jobs = {
    accept: jest.fn().mockResolvedValue({ jobId: 'audio-1', status: 'queued' }),
    claim: jest.fn().mockResolvedValue(undefined),
    renew: jest.fn().mockResolvedValue(true),
    checkpoint: jest.fn().mockResolvedValue(true),
    finish: jest.fn().mockResolvedValue(true),
    fail: jest.fn().mockResolvedValue(true),
    discardExpiredFailedAudio: jest.fn().mockResolvedValue(0),
    progress: jest.fn().mockResolvedValue({ pending: 0, failed: 0 }),
  };
  const makeQueue = () => new MeetingAudioSttQueueService(
    stt as unknown as STTService, meetings as unknown as MeetingService, events as unknown as EventEmitter2,
    { get: (key: string) => config[key] } as unknown as ConfigService, jobs as unknown as MeetingAudioJobRepository,
    metrics as unknown as MetricsService,
  );
  return { queue: makeQueue(), makeQueue, stt, meetings, events, jobs, metrics };
}

describe('MeetingAudioSttQueueService', () => {
  it('runs failed audio retention in a bounded batch and skips it during shutdown', async () => {
    const { queue, jobs } = setup();
    await queue.discardExpiredFailedAudio();
    expect(jobs.discardExpiredFailedAudio).toHaveBeenCalledWith(500);
    expect(jobs.claim).not.toHaveBeenCalled();
    queue.onModuleDestroy();
    await queue.discardExpiredFailedAudio();
    expect(jobs.discardExpiredFailedAudio).toHaveBeenCalledTimes(1);
  });

  it('acknowledges and schedules audio after the repository commits acceptance', async () => {
    const { queue, events, jobs } = setup();
    const accepted = deferred<{ jobId: string; status: 'queued' }>();
    jobs.accept.mockReturnValueOnce(accepted.promise);
    const pending = queue.enqueue(sample);

    expect(jobs.accept).toHaveBeenCalledWith(sample, {
      jobs: 500, roomJobs: 125, hostJobs: 250, bytes: 64 * 1024 ** 2,
      roomBytes: 24 * 1024 ** 2, hostBytes: 32 * 1024 ** 2,
    });
    expect(events.emit).not.toHaveBeenCalled();
    expect(jobs.claim).not.toHaveBeenCalled();
    accepted.resolve({ jobId: 'durable-audio', status: 'queued' });

    await expect(pending).resolves.toEqual({ jobId: 'durable-audio', status: 'queued' });
    expect(events.emit).toHaveBeenCalledWith('meeting.audio.status', expect.objectContaining({
      sessionId, sourceId: 'tab-a', event: 'stt:queued',
    }));
    expect(jobs.claim).toHaveBeenCalled();
  });

  it('validates empty, invalid, and excessive payloads before touching storage', async () => {
    const { queue, jobs } = setup();

    await expect(queue.enqueue({ ...sample, audioBuffer: Buffer.alloc(0) })).rejects.toThrow(BadRequestException);
    await expect(queue.enqueue({ ...sample, meta: { ...sample.meta, chunkSeq: -1 } })).rejects.toThrow(BadRequestException);
    await expect(queue.enqueue({ ...sample, audioBuffer: Buffer.alloc(10 * 1024 ** 2 + 1) })).rejects.toThrow(BadRequestException);
    expect(jobs.accept).not.toHaveBeenCalled();
  });

  it('preserves duplicate and draining responses without scheduling a second job', async () => {
    const { queue, jobs, events } = setup();
    const duplicate = { jobId: 'first-id', status: 'rejected', reason: 'duplicate_chunk' };
    const closing = { jobId: '', status: 'rejected', reason: 'audio_session_draining' };
    jobs.accept.mockResolvedValueOnce(duplicate).mockResolvedValueOnce(closing);

    await expect(queue.enqueue(sample)).resolves.toEqual(duplicate);
    await expect(queue.enqueue(sample)).resolves.toEqual(closing);
    expect(jobs.claim).not.toHaveBeenCalled();
    expect(events.emit).not.toHaveBeenCalled();
  });

  it('reports backpressure without acknowledging or starting work for an unaccepted chunk', async () => {
    const { queue, jobs, events, metrics } = setup();
    const backpressure = { jobId: '', status: 'rejected', reason: 'audio_host_queue_full' };
    jobs.accept.mockResolvedValueOnce(backpressure);

    await expect(queue.enqueue(sample)).resolves.toEqual(backpressure);
    expect(jobs.claim).not.toHaveBeenCalled();
    expect(events.emit).not.toHaveBeenCalled();
    expect(metrics.recordMeetingAudioAdmission).toHaveBeenCalledWith('audio_host_queue_full');
    expect(metrics.recordMeetingAudioDuration).toHaveBeenCalledWith('admission', expect.any(Number));
  });

  it('measures queue age and processing time separately on an accepted job', async () => {
    const { queue, jobs, metrics } = setup();
    jobs.claim.mockResolvedValueOnce(claim({ createdAt: new Date(Date.now() - 2_000) }));

    await queue.processDueJobs();

    expect(metrics.recordMeetingAudioDuration).toHaveBeenCalledWith('queue_age_at_claim', expect.any(Number));
    const [, queueAge] = metrics.recordMeetingAudioDuration.mock.calls.find(([stage]) => stage === 'queue_age_at_claim')!;
    expect(queueAge).toBeGreaterThanOrEqual(2);
    const [, completionAge] = metrics.recordMeetingAudioDuration.mock.calls.find(([stage]) => stage === 'completion_age')!;
    expect(completionAge).toBeGreaterThanOrEqual(queueAge);
    expect(metrics.recordMeetingAudioDuration).toHaveBeenLastCalledWith('worker_attempt', expect.any(Number));
  });

  it.each([0, 2, -2])('finishes a verified silent PCM16 WAV (%s) without invoking STT', async level => {
    const { queue, jobs, stt, meetings, events } = setup();
    const job = claim({ audioBuffer: pcm16Wav(level, true) });
    jobs.claim.mockResolvedValueOnce(job);

    await queue.processDueJobs();

    expect(stt.transcribeWithHint).not.toHaveBeenCalled();
    expect(jobs.checkpoint).not.toHaveBeenCalled();
    expect(meetings.addTranscript).not.toHaveBeenCalled();
    expect(jobs.finish).toHaveBeenCalledWith(job, false);
    expect(jobs.fail).not.toHaveBeenCalled();
    expect(events.emit).toHaveBeenLastCalledWith('meeting.audio.status', expect.objectContaining({
      event: 'stt:empty', reason: 'silence',
    }));
  });

  it('does not emit empty when a silent WAV worker has lost the lease', async () => {
    const { queue, jobs, stt, events } = setup();
    jobs.claim.mockResolvedValueOnce(claim({ audioBuffer: pcm16Wav(0) }));
    jobs.finish.mockResolvedValueOnce(false);

    await queue.processDueJobs();

    expect(stt.transcribeWithHint).not.toHaveBeenCalled();
    expect(jobs.fail).not.toHaveBeenCalled();
    expect(events.emit).not.toHaveBeenCalledWith('meeting.audio.status', expect.objectContaining({ event: 'stt:empty' }));
  });

  it.each(['unknown container', 'truncated WAV', 'metadata only', 'non-PCM16 WAV', 'very quiet PCM16 signal'])(
    'passes %s through to STT', async format => {
      const { queue, jobs, stt, meetings } = setup();
      let audio = pcm16Wav(0);
      if (format === 'unknown container') audio = Buffer.alloc(3000);
      if (format === 'truncated WAV') audio = audio.subarray(0, -2);
      if (format === 'metadata only') audio.write('JUNK', 36);
      if (format === 'non-PCM16 WAV') {
        audio.writeUInt16LE(3, 20);
        audio.writeUInt32LE(64_000, 28);
        audio.writeUInt16LE(4, 32);
        audio.writeUInt16LE(32, 34);
      }
      if (format === 'very quiet PCM16 signal') audio.writeInt16LE(-3, audio.length - 2);
      jobs.claim.mockResolvedValueOnce(claim({ audioBuffer: audio }));

      await queue.processDueJobs();

      expect(stt.transcribeWithHint).toHaveBeenCalledWith('whisper-rest', audio, 'ko');
      expect(meetings.addTranscript).toHaveBeenCalledTimes(1);
      expect(jobs.fail).not.toHaveBeenCalled();
    },
  );

  it.each(['.', '・・・', '😊 —'])('does not publish transcript text containing only symbols: %s', async text => {
    const { queue, jobs, stt, events, meetings } = setup();
    jobs.claim.mockResolvedValueOnce(claim());
    stt.transcribeWithHint.mockResolvedValueOnce({ ...sttResult, text });

    await queue.processDueJobs();

    expect(jobs.finish).toHaveBeenCalledTimes(1);
    expect(meetings.addTranscript).not.toHaveBeenCalled();
    expect(events.emitAsync).not.toHaveBeenCalled();
    expect(jobs.fail).not.toHaveBeenCalled();
    expect(events.emit).toHaveBeenLastCalledWith('meeting.audio.status', expect.objectContaining({ event: 'stt:empty' }));
  });

  it.each(['감사합니다.', 'O’Connor', '42'])('keeps real speech or numbers: %s', async text => {
    const { queue, jobs, stt, events, meetings } = setup();
    jobs.claim.mockResolvedValueOnce(claim());
    stt.transcribeWithHint.mockResolvedValueOnce({ ...sttResult, text });

    await queue.processDueJobs();

    expect(meetings.addTranscript).toHaveBeenCalledWith(sessionId, expect.objectContaining({ text }), 'audio-1');
    expect(events.emit).toHaveBeenLastCalledWith('meeting.audio.status', expect.objectContaining({ event: 'transcript:final', text }));
  });

  it('saves each tagged voice separately with deterministic IDs when a checkpoint is replayed', async () => {
    const { queue, jobs, stt, meetings } = setup();
    const separate = ['첫 의견', '다른 의견'].map((text, index) => ({
      text, start: index, end: index + 1, confidence: 1, speakerTag: index + 1,
    }));
    stt.transcribeWithHint.mockResolvedValueOnce({ ...sttResult, segments: separate });
    jobs.claim.mockResolvedValueOnce(claim());
    await queue.processDueJobs();
    const calls = meetings.addTranscript.mock.calls.slice();
    expect(calls.map(([, dto]) => [dto.text, dto.speakerName])).toEqual([['첫 의견', '화자 1'], ['다른 의견', '화자 2']]);
    expect(new Set(calls.map(call => call[2])).size).toBe(2);
    jobs.claim.mockResolvedValueOnce(claim({ outcome: jobs.checkpoint.mock.calls[0]![1], audioBuffer: null }));
    await queue.processDueJobs();
    expect(meetings.addTranscript.mock.calls.slice(2)).toEqual(calls);
  });

  it('publishes final only after an STT checkpoint, transcript write, delivery, and job commit', async () => {
    const { queue, jobs, stt, meetings, events } = setup();
    const checkpointed = deferred<unknown>();
    const saved = deferred<typeof transcript>();
    const delivered = deferred<unknown[]>();
    const delivering = deferred<void>();
    jobs.claim.mockResolvedValueOnce(claim());
    jobs.checkpoint.mockImplementationOnce(async (_job, outcome) => { checkpointed.resolve(outcome); return true; });
    meetings.addTranscript.mockReturnValueOnce(saved.promise);
    events.emitAsync.mockImplementationOnce(() => { delivering.resolve(); return delivered.promise; });

    const worker = queue.processDueJobs();
    const checkpoint = await checkpointed.promise;
    expect(stt.transcribeWithHint).toHaveBeenCalledWith('whisper-rest', sample.audioBuffer, 'ko');
    expect(checkpoint).toEqual({
      transcriptText: transcript.text, provider: 'canvas-stt', confidence: 0.9,
      startMs: 1_700_000_000_000, endMs: 1_700_000_002_000, durationMs: 2_000,
    });
    expect(events.emitAsync).not.toHaveBeenCalled();
    saved.resolve(transcript);
    await delivering.promise;
    expect(jobs.finish).not.toHaveBeenCalled();

    delivered.resolve([]);
    await worker;
    expect(meetings.addTranscript).toHaveBeenCalledWith(sessionId, expect.objectContaining({ text: transcript.text }), 'audio-1');
    expect(events.emitAsync).toHaveBeenCalledWith('meeting.audio.transcript.committed', { sessionId, userId, transcript });
    expect(jobs.finish).toHaveBeenCalledTimes(1);
    expect(events.emit).toHaveBeenLastCalledWith('meeting.audio.status', expect.objectContaining({ event: 'transcript:final' }));
  });

  it('retries failed delivery from a persisted outcome after the worker changes', async () => {
    const { queue, makeQueue, stt, jobs, events, meetings } = setup({ MEETING_AUDIO_STT_RETRY_BASE_MS: 100 });
    jobs.claim.mockResolvedValueOnce(claim());
    events.emitAsync.mockRejectedValueOnce(new Error('Redis unavailable'));

    await queue.processDueJobs();
    expect(jobs.fail).toHaveBeenCalledWith(expect.objectContaining({ id: 'audio-1' }), 'transcript_delivery_failed:Redis unavailable', 100);
    expect(jobs.finish).not.toHaveBeenCalled();
    expect(events.emit).not.toHaveBeenCalledWith('meeting.audio.status', expect.objectContaining({ event: 'transcript:final' }));

    const outcome = jobs.checkpoint.mock.calls[0]![1];
    await queue.onModuleDestroy();
    const restarted = makeQueue();
    jobs.claim.mockResolvedValueOnce(claim({ attempts: 1, audioBuffer: null, outcome, leaseToken: 'lease-2' }));
    await restarted.processDueJobs();

    expect(stt.transcribeWithHint).toHaveBeenCalledTimes(1);
    expect(jobs.finish).toHaveBeenCalledWith(expect.objectContaining({ id: 'audio-1', leaseToken: 'lease-2' }));
    expect(meetings.addTranscript.mock.calls[1]).toEqual(meetings.addTranscript.mock.calls[0]);
  });

  it('does not save or complete work if the storage fence has moved to another lease', async () => {
    const { queue, jobs, meetings, events } = setup();
    jobs.claim.mockResolvedValueOnce(claim());
    jobs.checkpoint.mockResolvedValueOnce(false);

    await queue.processDueJobs();

    expect(meetings.addTranscript).not.toHaveBeenCalled();
    expect(events.emitAsync).not.toHaveBeenCalled();
    expect(jobs.finish).not.toHaveBeenCalled();
    expect(jobs.fail).not.toHaveBeenCalled();
  });

  it('lets a fast room complete while one room is transcribing', async () => {
    const { queue, jobs, stt } = setup();
    const slow = deferred<typeof sttResult>();
    const fast = deferred<void>();
    stt.transcribeWithHint.mockReturnValueOnce(slow.promise);
    jobs.claim.mockResolvedValueOnce(claim()).mockResolvedValueOnce(claim({ id: 'audio-fast', sessionId: 'session-b' }));
    jobs.finish.mockImplementation(async job => { if (job.id === 'audio-fast') fast.resolve(); return true; });

    const worker = queue.processDueJobs();
    await fast.promise;
    expect(jobs.finish).toHaveBeenCalledTimes(1);
    expect(jobs.claim).toHaveBeenCalledWith(2, 30_000);
    slow.resolve(sttResult);
    await worker;
    expect(jobs.finish).toHaveBeenCalledTimes(2);
  });

  it('waits on shared pending rows and reports audio that could not be saved', async () => {
    const { queue, jobs } = setup({ MEETING_AUDIO_QUEUE_POLL_INTERVAL_MS: 25 });
    jobs.progress.mockResolvedValueOnce({ pending: 1, failed: 0 }).mockResolvedValueOnce({ pending: 0, failed: 1 });
    await expect(queue.drainSession(sessionId)).rejects.toThrow('Meeting audio could not be saved');
    await expect(queue.drainSession(sessionId)).resolves.toBeUndefined();
  });

  it('times out an unfinished drain', async () => {
    const { queue, jobs } = setup({ MEETING_AUDIO_QUEUE_DRAIN_TIMEOUT_MS: 5 });
    jobs.progress.mockResolvedValue({ pending: 1, failed: 0 });
    await expect(queue.drainSession(sessionId)).rejects.toThrow(ServiceUnavailableException);
  });

  it('keeps an undecodable accepted chunk for a later retry without declaring it complete', async () => {
    const { queue, jobs, stt } = setup();
    jobs.claim.mockResolvedValueOnce(claim());
    stt.transcribeWithHint.mockRejectedValueOnce(new AudioDecodeError('bad container'));

    await queue.processDueJobs();

    expect(jobs.fail).toHaveBeenCalledWith(expect.objectContaining({ id: 'audio-1' }), 'audio_decode_error:bad container', undefined);
    expect(jobs.finish).not.toHaveBeenCalled();
    expect(jobs.checkpoint).not.toHaveBeenCalled();
  });
});
