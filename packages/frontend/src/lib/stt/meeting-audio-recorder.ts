import { BaseSTTProvider } from './base-stt-provider';

export interface MeetingAudioChunk {
  sessionId: string;
  sourceId: string;
  recordingSpeaker?: string;
  chunkSeq: number;
  clientCapturedAt: number;
  clientDurationMs: number;
  language: string;
  blob: Blob;
  retransmit: boolean;
}

export class MeetingAudioQueueBusyError extends Error {
  constructor(readonly reason: string) {
    super(reason);
  }
}

export function isMeetingAudioQueueFull(reason: unknown): reason is string {
  return reason === 'audio_queue_full' || reason === 'audio_room_queue_full' || reason === 'audio_host_queue_full';
}

type MeetingAudioLimitReason = 'beta_minutes_exhausted' | 'beta_meeting_limit';

export function isMeetingAudioLimit(reason: unknown): reason is MeetingAudioLimitReason {
  return reason === 'beta_minutes_exhausted' || reason === 'beta_meeting_limit';
}

export class MeetingAudioLimitError extends Error {
  constructor(readonly reason: MeetingAudioLimitReason) {
    super(reason);
  }
}

const MIME_TYPES = ['audio/webm;codecs=opus', 'audio/webm', 'audio/ogg;codecs=opus', 'audio/mp4'];
const AUDIO_BACKPRESSURE_DELAYS_MS = [250, 500, 1_000] as const;
const DIGITAL_RESIDUAL_PEAK = 8 / 32768;
const DIGITAL_RESIDUAL_POWER = (2 / 32768) ** 2;
const BOUNDARY_IMPULSE_POWER = 10 ** (-69 / 10);
const BOUNDARY_IMPULSE_MAX_PEAK = 0.008;
const BOUNDARY_NOISE_POWER = 10 ** (-57 / 10);
const BOUNDARY_NOISE_SECONDS = 0.04;
const MIN_BOUNDARY_CROSSING_RATE = 0.15;
const QUIET_WINDOW_POWER = 10 ** (-45 / 10);
const ONSET_WINDOW_POWER = 10 ** (-34 / 10);
const MAX_NOISE_POWER_RATIO = 10 ** (3 / 10);
const MAX_NOISE_PEAK = 0.025;
const MAX_ONSET_PEAK = 0.065;
const MIN_NOISE_CROSSING_RATE = 0.18;
const MIN_NOISE_WINDOWS = 4;
const ONSET_SECONDS = 0.5;
const MIN_CROSSING_SECONDS = 0.02;
const ANALYSIS_SAMPLE_RATE = 16_000;
const ANALYSIS_TIMEOUT_MS = 350;

function hasShortNoiseAtBoundary(samples: Float32Array, sampleRate: number, windowLength: number): boolean {
  const noiseLength = Math.round(sampleRate * BOUNDARY_NOISE_SECONDS);
  if (noiseLength < 2 || noiseLength >= windowLength) return false;
  let crossings = 0;
  for (let index = 1; index < noiseLength; index++) {
    if ((samples[index - 1]! < 0) !== (samples[index]! < 0)) crossings += 1;
  }
  if (crossings / noiseLength < MIN_BOUNDARY_CROSSING_RATE) return false;

  let remainingPower = 0;
  for (let index = noiseLength; index < windowLength; index++) {
    const sample = samples[index]!;
    if (Math.abs(sample) > DIGITAL_RESIDUAL_PEAK) return false;
    remainingPower += sample * sample;
  }
  return remainingPower <= DIGITAL_RESIDUAL_POWER * (windowLength - noiseLength);
}

function isQuietBackground(samples: Float32Array, sampleRate: number): boolean {
  if (!samples.length) return false;
  const windowLength = Math.max(1, Math.round(sampleRate / 10));
  let hasSignal = false;
  let quietestPower = Number.POSITIVE_INFINITY;
  let loudestPower = 0;
  let fullWindows = 0;
  let hasPostOnsetSignal = false;

  for (let start = 0; start < samples.length; start += windowLength) {
    const end = Math.min(start + windowLength, samples.length);
    const length = end - start;
    let windowPeak = 0;
    let squaredSum = 0;
    let crossings = 0;
    let previous = samples[start]!;
    for (let index = start; index < end; index++) {
      const sample = samples[index]!;
      windowPeak = Math.max(windowPeak, Math.abs(sample));
      squaredSum += sample * sample;
      if ((previous < 0) !== (sample < 0)) crossings += 1;
      previous = sample;
    }
    const power = squaredSum / length;
    if (!Number.isFinite(power)) return false;
    if (windowPeak <= DIGITAL_RESIDUAL_PEAK && power <= DIGITAL_RESIDUAL_POWER) continue;
    // The first Opus frames can retain a short impulse or hiss from before the boundary.
    if (start === 0 && samples.length >= windowLength * 2 && windowPeak <= BOUNDARY_IMPULSE_MAX_PEAK) {
      const isImpulse = power <= BOUNDARY_IMPULSE_POWER && power * 128 <= windowPeak ** 2;
      if (isImpulse || (power <= BOUNDARY_NOISE_POWER && hasShortNoiseAtBoundary(samples, sampleRate, windowLength))) {
        continue;
      }
    }
    hasSignal = true;

    // Browser capture processing can briefly amplify low noise at each restart.
    const duringOnset = start < sampleRate * ONSET_SECONDS;
    if (power > (duringOnset ? ONSET_WINDOW_POWER : QUIET_WINDOW_POWER)
        || windowPeak > (duringOnset ? MAX_ONSET_PEAK : MAX_NOISE_PEAK)) return false;
    if (length >= sampleRate * MIN_CROSSING_SECONDS && crossings / length < MIN_NOISE_CROSSING_RATE) return false;
    // Full post-onset windows establish stationarity. A partial tail can still veto it.
    if (duringOnset) continue;
    hasPostOnsetSignal = true;
    if (length !== windowLength) continue;
    quietestPower = Math.min(quietestPower, power);
    loudestPower = Math.max(loudestPower, power);
    fullWindows += 1;
  }

  if (!hasSignal) return true;
  // A longer clip can begin with the tail of the previous chunk's background noise.
  if (!hasPostOnsetSignal && samples.length >= sampleRate) return true;
  // Require several steady, noise-like windows. Low volume alone is not evidence.
  return fullWindows >= MIN_NOISE_WINDOWS
    && quietestPower > 0 && loudestPower <= quietestPower * MAX_NOISE_POWER_RATIO;
}

/** Records independently decodable files and keeps unacknowledged uploads available for retry. */
export abstract class MeetingAudioRecorder extends BaseSTTProvider {
  private recorder: MediaRecorder | null = null;
  private chunkTimer: ReturnType<typeof setTimeout> | null = null;
  private recorderStopped = Promise.resolve();
  private readonly outbox: MeetingAudioChunk[] = [];
  private sending: Promise<void> | null = null;
  private audioDecoder: OfflineAudioContext | null = null;
  private chunkSeq = 0;
  private sourceId = '';
  private recordingSpeaker = '';
  private paused = false;
  private acquiring = false;
  private connected = false;
  private announcedEnd = false;
  private audioLimitReached = false;
  private language = 'ko';
  protected sessionId: string | null = null;

  constructor(private readonly chunkSeconds: number) {
    super();
  }

  get isSupported(): boolean {
    return typeof MediaRecorder !== 'undefined' &&
      typeof navigator !== 'undefined' &&
      typeof navigator.mediaDevices?.getUserMedia === 'function';
  }

  get unsupportedReason(): string | undefined {
    return this.isSupported ? undefined : '이 브라우저에서는 마이크로 녹음할 수 없습니다.';
  }

  setSessionId(sessionId: string): void {
    if (this.sessionId !== sessionId) {
      this.recordingSpeaker = '';
      this.audioLimitReached = false;
    }
    this.sessionId = sessionId;
  }

  setRecordingSpeaker(name: string): void {
    if (name === this.recordingSpeaker) return;
    this.recordingSpeaker = name;
    // Finish the old speaker's file before the next speaker starts recording.
    if (this.isRunning) this.stopChunk();
  }

  get canAssignSpeaker(): boolean {
    return this.isRunning;
  }

  protected abstract upload(chunk: MeetingAudioChunk): Promise<void>;

  async start(language: string): Promise<void> {
    if (this.audioLimitReached || this.acquiring || this.recorder || !this.guardStart()) return;
    if (!this.sessionId) return;
    this.isRunning = true;
    this.acquiring = true;
    this.announcedEnd = false;
    this.connected = false;
    this.paused = false;
    this.language = language;
    this.chunkSeq = 0;
    this.sourceId = globalThis.crypto.randomUUID?.() ??
      Array.from(globalThis.crypto.getRandomValues(new Uint8Array(16)), value => value.toString(16).padStart(2, '0')).join('');

    const microphone = await this.acquireMicrophone();
    this.acquiring = false;
    if (!microphone || !this.isRunning) {
      this.isRunning = false;
      this.releaseStream();
      return;
    }
    if (!this.paused) this.startChunk(microphone);
  }

  stop(): void {
    if (!this.isRunning && !this.recorder) return;
    void this.stopAndFlush().catch(error => this.onError?.(error));
  }

  async stopAndFlush(): Promise<void> {
    this.isRunning = false;
    this.stopChunk();
    await this.recorderStopped;
    this.releaseStream();
    // A recording callback may have added the final chunk while an upload was in progress.
    do {
      await this.drainUploads();
    } while (this.outbox.length);
    this.audioDecoder = null;
    if (!this.announcedEnd) {
      this.announcedEnd = true;
      this.onEnd?.();
    }
  }

  pause(): void {
    if (!this.isRunning || this.paused) return;
    this.paused = true;
    this.stopChunk();
  }

  resume(): void {
    if (!this.isRunning || !this.paused) return;
    this.paused = false;
    if (this.stream && !this.recorder) this.startChunk(this.stream);
  }

  private startChunk(stream: MediaStream): void {
    const sessionId = this.sessionId;
    if (!sessionId) return;
    try {
      const mimeType = MIME_TYPES.find(type => MediaRecorder.isTypeSupported(type));
      const recorder = mimeType ? new MediaRecorder(stream, { mimeType }) : new MediaRecorder(stream);
      const startMs = Date.now();
      const sourceId = this.sourceId;
      const recordingSpeaker = this.recordingSpeaker;
      this.recorder = recorder;
      recorder.onstart = () => {
        if (!this.isRunning || this.connected) return;
        this.connected = true;
        this.onConnected?.();
      };
      recorder.ondataavailable = ({ data }) => {
        if (this.audioLimitReached || !data.size) return;
        this.outbox.push({
          sessionId, sourceId, blob: data, chunkSeq: ++this.chunkSeq, clientCapturedAt: startMs,
          ...(recordingSpeaker ? { recordingSpeaker } : {}),
          clientDurationMs: Math.max(1, Date.now() - startMs), language: this.language, retransmit: false,
        });
        void this.drainUploads().catch(error => {
          if (this.isRunning) this.onError?.(error);
        });
      };
      recorder.onerror = () => this.onError?.(new Error('마이크 녹음이 중단되었습니다.'));
      let markStopped!: () => void;
      this.recorderStopped = new Promise(resolve => { markStopped = resolve; });
      recorder.onstop = () => {
        this.recorder = null;
        this.clearChunkTimer();
        markStopped();
        if (this.isRunning && stream.active && !this.paused) this.startChunk(stream);
        else if (!stream.active) this.stop();
      };
      try {
        recorder.start();
      } catch (error) {
        markStopped();
        this.recorder = null;
        throw error;
      }
      // MediaRecorder timeslices can omit the WebM header from later blobs.
      this.chunkTimer = setTimeout(() => this.stopChunk(), Math.max(1, this.chunkSeconds) * 1000);
    } catch {
      this.isRunning = false;
      this.releaseStream();
      this.onError?.(new Error('마이크 녹음을 시작할 수 없습니다.'));
    }
  }

  private stopChunk(): void {
    this.clearChunkTimer();
    if (this.recorder && this.recorder.state !== 'inactive') this.recorder.stop();
  }

  private clearChunkTimer(): void {
    if (this.chunkTimer !== null) clearTimeout(this.chunkTimer);
    this.chunkTimer = null;
  }

  private drainUploads(): Promise<void> {
    if (!this.sending) {
      this.sending = this.sendPending().finally(() => { this.sending = null; });
    }
    return this.sending;
  }

  private async shouldSkip(clip: Blob): Promise<boolean> {
    if (typeof OfflineAudioContext === 'undefined') return false;
    let timeout: ReturnType<typeof setTimeout> | undefined;
    try {
      const decoder = this.audioDecoder ??= new OfflineAudioContext(1, 1, ANALYSIS_SAMPLE_RATE);
      const audio = await Promise.race([
        clip.arrayBuffer().then(bytes => decoder.decodeAudioData(bytes)),
        new Promise<null>(resolve => { timeout = setTimeout(() => resolve(null), ANALYSIS_TIMEOUT_MS); }),
      ]);
      if (!audio || !audio.numberOfChannels || !Number.isFinite(audio.sampleRate) || audio.sampleRate <= 0) return false;
      for (let channel = 0; channel < audio.numberOfChannels; channel++) {
        if (!isQuietBackground(audio.getChannelData(channel), audio.sampleRate)) return false;
      }
      return true;
    } catch {
      // Unsupported containers or unavailable decoding must not suppress speech.
      return false;
    } finally {
      if (timeout !== undefined) clearTimeout(timeout);
    }
  }

  private async sendPending(): Promise<void> {
    // A single budget covers this FIFO drain, including a final flush with multiple buffered chunks.
    let retries = 0;
    for (let chunk = this.outbox[0]; chunk; chunk = this.outbox[0]) {
      if (!chunk.retransmit && await this.shouldSkip(chunk.blob)) {
        this.outbox.shift();
        continue;
      }
      for (;;) {
        try {
          await this.upload(chunk);
          break;
        } catch (error) {
          if (error instanceof MeetingAudioLimitError) {
            this.audioLimitReached = true;
            this.isRunning = false;
            // Acknowledged uploads are already server-owned. Only unsent audio is discarded.
            this.outbox.length = 0;
            this.stopChunk();
            this.releaseStream();
            this.onError?.(error);
            return;
          }
          chunk.retransmit = true;
          const retryAfter = AUDIO_BACKPRESSURE_DELAYS_MS[retries];
          if (!(error instanceof MeetingAudioQueueBusyError) || retryAfter === undefined) throw error;
          retries += 1;
          await new Promise<void>(resolve => setTimeout(resolve, retryAfter));
        }
      }
      this.outbox.shift();
    }
  }
}
