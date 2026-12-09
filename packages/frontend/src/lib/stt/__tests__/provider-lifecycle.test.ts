/**
 * provider-lifecycle Tests — EPIC #1312 B-2
 *
 * 검증:
 * 1. isRestFallbackEnabled — flag pass-through
 * 2. needsSessionId — backend-meeting-audio-stream / whisper → true, 그 외 → false
 * 3. nextSttProviderKind — fallback 전환 매트릭스
 *    - 알 수 없는 메시지 → null
 */

import { afterEach, beforeEach, describe, it, expect, vi } from 'vitest';
import { BackendMeetingAudioStreamProvider } from '../backend-meeting-audio-stream-provider';
import { MeetingAudioQueueBusyError } from '../meeting-audio-recorder';
import {
  isRestFallbackEnabled,
  needsSessionId,
  nextSttProviderKind,
} from '../provider-lifecycle';
import type { SttConfig } from '@/lib/api/stt-config';

function cfg(over: Partial<SttConfig> = {}): SttConfig {
  return {
    provider: 'whisper',
    chunkSeconds: 4,
    restFallbackEnabled: true,
    ...over,
  } as SttConfig;
}

describe('isRestFallbackEnabled', () => {
  it('config flag를 그대로 반영', () => {
    expect(isRestFallbackEnabled(cfg({ restFallbackEnabled: true }))).toBe(true);
    expect(isRestFallbackEnabled(cfg({ restFallbackEnabled: false }))).toBe(false);
  });
});

describe('needsSessionId', () => {
  it('backend-meeting-audio-stream과 whisper만 true', () => {
    expect(needsSessionId('backend-meeting-audio-stream')).toBe(true);
    expect(needsSessionId('whisper')).toBe(true);
    expect(needsSessionId('canvas-stt-ws')).toBe(false);
    expect(needsSessionId('webspeech')).toBe(false);
  });
});

describe('nextSttProviderKind', () => {
  it('uses only queued audio paths when beta minutes are metered', () => {
    const metered = cfg({ meteredAudio: true });
    expect(nextSttProviderKind('backend-meeting-audio-stream', 'BACKEND_AUDIO_STREAM_UNAVAILABLE', metered)).toBe('whisper');
    expect(nextSttProviderKind('whisper', 'WHISPER_UNAVAILABLE', metered)).toBeNull();
  });

  it('allows configured same-app REST after backend WS unavailability', () => {
    expect(
      nextSttProviderKind('backend-meeting-audio-stream', 'BACKEND_AUDIO_STREAM_UNAVAILABLE', cfg()),
    ).toBe('whisper');
  });

  it('does not fall back from a legacy external socket', () => {
    expect(
      nextSttProviderKind('canvas-stt-ws', 'CANVAS_STT_WS_UNAVAILABLE', cfg({ restFallbackEnabled: true })),
    ).toBeNull();
  });

  it('does not use browser speech when REST is disabled', () => {
    expect(
      nextSttProviderKind('canvas-stt-ws', 'CANVAS_STT_WS_UNAVAILABLE', cfg({ restFallbackEnabled: false })),
    ).toBeNull();
  });

  it('does not use browser speech after same-app REST fails', () => {
    expect(
      nextSttProviderKind('whisper', 'WHISPER_UNAVAILABLE', cfg({ restFallbackEnabled: true })),
    ).toBeNull();
  });

  it('WHISPER_UNAVAILABLE + restFallback=false → null (fallback chain 소진)', () => {
    expect(
      nextSttProviderKind('whisper', 'WHISPER_UNAVAILABLE', cfg({ restFallbackEnabled: false })),
    ).toBeNull();
  });

  it('알 수 없는 메시지 → null', () => {
    expect(nextSttProviderKind('whisper', 'SOMETHING_ELSE', cfg())).toBeNull();
  });
});

describe('backend meeting microphone recording', () => {
  const recorders: FakeRecorder[] = [];
  const stopTrack = vi.fn();
  const stream = { active: true, getTracks: () => [{ stop: stopTrack }] };
  const getUserMedia = vi.fn(async () => stream);

  class FakeRecorder {
    static isTypeSupported = () => true;
    state = 'inactive';
    onstart: (() => void) | null = null;
    ondataavailable: ((event: { data: Blob }) => void) | null = null;
    onstop: (() => void) | null = null;

    constructor(readonly source: unknown) {
      recorders.push(this);
    }

    start(timeslice?: number) {
      expect(timeslice).toBeUndefined();
      this.state = 'recording';
      this.onstart?.();
    }

    stop() {
      this.state = 'inactive';
      const bytes = new Uint8Array(2500).fill(recorders.indexOf(this) + 1);
      const data = new Blob([bytes], { type: 'audio/webm' });
      data.arrayBuffer = async () => bytes.buffer;
      queueMicrotask(() => {
        this.ondataavailable?.({ data });
        this.onstop?.();
      });
    }
  }

  beforeEach(() => {
    vi.useFakeTimers();
    recorders.length = 0;
    stopTrack.mockClear();
    getUserMedia.mockClear();
    vi.stubGlobal('MediaRecorder', FakeRecorder);
    vi.stubGlobal('navigator', { mediaDevices: { getUserMedia } });
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  function setUpProvider() {
    const emit = vi.fn((_event: string, _payload: unknown) => true);
    const provider = new BackendMeetingAudioStreamProvider(2);
    provider.setSessionId('test-session');
    provider.setEmit(emit);
    provider.onConnected = vi.fn();
    const onEnd = vi.fn();
    provider.onEnd = onEnd;
    return { provider, emit, onEnd };
  }

  const sampleRate = 16000;

  function pcm(...channels: Float32Array[]) {
    return {
      numberOfChannels: channels.length,
      sampleRate,
      getChannelData: (channel: number) => channels[channel]!,
    };
  }

  function installDecoder(decode = vi.fn<[ArrayBuffer], Promise<ReturnType<typeof pcm>>>()) {
    vi.stubGlobal('OfflineAudioContext', class {
      decodeAudioData = decode;
    });
    return decode;
  }

  function hiss(db: number, seconds = 1) {
    let seed = 12345;
    const peak = Math.sqrt(3) * 10 ** (db / 20);
    return Float32Array.from({ length: sampleRate * seconds }, () => {
      seed = (Math.imul(1664525, seed) + 1013904223) >>> 0;
      return (2 * seed / 4294967296 - 1) * peak;
    });
  }

  function quietVoicedControl() {
    return Float32Array.from({ length: sampleRate }, (_, index) => 0.004 * Math.sin(index * 2 * Math.PI * 180 / sampleRate));
  }

  function quietVariableControl() {
    const samples = hiss(-58);
    for (let index = 3200; index < 4800; index++) {
      samples[index] = 0.012 * Math.sin(index * 2 * Math.PI * 180 / sampleRate);
    }
    return samples;
  }

  function observedNoiseTransition() {
    const windowLength = sampleRate / 10;
    const levels = [-35.5, -38.8, -41.9, -45.8, -49.7];
    const samples = new Float32Array(windowLength * 40 + sampleRate * 0.04);
    for (let window = 0; window < 40; window++) {
      const db = levels[window] ?? (-51.8 - (window % 5) / 2);
      samples.set(hiss(db, 0.1), window * windowLength);
    }
    samples.set(hiss(-57.3, 0.04), windowLength * 40);
    samples[0] = 0.053;
    return samples;
  }

  function voicedOnsetWithNoise() {
    const samples = observedNoiseTransition();
    samples.set(quietVoicedControl().subarray(0, sampleRate / 10).map(sample => sample * 6));
    return samples;
  }

  function voicedPartialTail() {
    const samples = observedNoiseTransition();
    const tail = quietVoicedControl().subarray(0, sampleRate * 0.04);
    samples.set(tail, samples.length - tail.length);
    return samples;
  }

  function clipBoundaryImpulse() {
    const samples = new Float32Array(sampleRate);
    samples.set([0.0055, -0.004, 0.003, -0.002, 0.001, -0.0005]);
    return samples;
  }

  it.each([
    ['exact zeros', () => new Float32Array(sampleRate)],
    ['near-digital residual', () => new Float32Array(sampleRate).fill(2 / 32768)],
    ['the small decaying residual after a noise clip', () => {
      const samples = new Float32Array(sampleRate);
      samples.set(quietVoicedControl().subarray(0, sampleRate / 10).map(sample => sample * 0.002));
      samples[0] = 0.000071;
      return samples;
    }],
    ['a clipped tail of background hiss followed by silence', () => {
      const samples = new Float32Array(sampleRate);
      samples.set(hiss(-46, 0.1));
      return samples;
    }],
    ['a 13ms burst of low background noise at the clip boundary', () => {
      const samples = new Float32Array(sampleRate);
      samples.set(hiss(-53, 0.013), 80);
      return samples;
    }],
    ['a brief encoder impulse at the start of silence', clipBoundaryImpulse],
    ['stationary -58 dBFS hiss', () => hiss(-58)],
    ['stationary -46 dBFS hiss', () => hiss(-46)],
    ['the observed noisy onset followed by quiet stationary hiss', observedNoiseTransition],
  ])('does not upload a decoded clip with %s', async (_label, createSamples) => {
    const decode = installDecoder().mockResolvedValue(pcm(createSamples()));
    const { provider, emit, onEnd } = setUpProvider();
    await provider.start('ko');
    await vi.advanceTimersByTimeAsync(1000);

    await provider.stopAndFlush();
    expect(decode).toHaveBeenCalledOnce();
    expect(emit).not.toHaveBeenCalled();
    expect(onEnd).toHaveBeenCalledOnce();
  });

  it.each([
    ['a quiet voiced signal', () => pcm(quietVoicedControl())],
    ['a sustained signal above the digital residual power', () => pcm(quietVoicedControl().map(sample => sample / 20))],
    ['a quiet voiced onset followed by silence', () => {
      const samples = new Float32Array(sampleRate);
      samples.set(quietVoicedControl().subarray(0, sampleRate / 10));
      return pcm(samples);
    }],
    ['a very short, quiet voiced onset at the clip boundary', () => {
      const samples = new Float32Array(sampleRate);
      samples.set(quietVoicedControl().subarray(0, sampleRate * 0.025).map(sample => sample * 0.75), 80);
      return pcm(samples);
    }],
    ['a voiced burst in a quiet window', () => pcm(quietVariableControl())],
    ['a brief nonzero clip', () => pcm(hiss(-58, 0.2))],
    ['a very quiet voiced onset and a boundary impulse', () => {
      const samples = clipBoundaryImpulse();
      const onset = quietVoicedControl().subarray(0, sampleRate / 10);
      for (let index = 0; index < onset.length; index++) samples[index]! += onset[index]! / 4;
      return pcm(samples);
    }],
    ['speech-like signal in one channel', () => pcm(new Float32Array(sampleRate), quietVoicedControl())],
    ['a voiced onset followed by quiet stationary noise', () => pcm(voicedOnsetWithNoise())],
    ['a quiet voiced partial tail after stationary noise', () => pcm(voicedPartialTail())],
  ])('uploads %s', async (_label, createPcm) => {
    installDecoder().mockResolvedValue(createPcm());
    const { provider, emit } = setUpProvider();
    await provider.start('ko');
    await vi.advanceTimersByTimeAsync(1000);

    await provider.stopAndFlush();
    expect(emit).toHaveBeenCalledOnce();
  });

  it('uploads a clip if native audio decoding rejects the container', async () => {
    installDecoder().mockRejectedValue(new Error('unsupported container'));
    const { provider, emit } = setUpProvider();
    await provider.start('ko');

    await provider.stopAndFlush();
    expect(emit).toHaveBeenCalledOnce();
  });

  it('uploads a clip if native decoding does not complete in time', async () => {
    installDecoder().mockReturnValue(new Promise(() => {}));
    const { provider, emit, onEnd } = setUpProvider();
    await provider.start('ko');
    const finishing = provider.stopAndFlush();
    await vi.advanceTimersByTimeAsync(349);
    expect(emit).not.toHaveBeenCalled();
    expect(onEnd).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1);

    await finishing;
    expect(emit).toHaveBeenCalledOnce();
    expect(onEnd).toHaveBeenCalledOnce();
  });

  it('skips a paused noise clip but awaits analysis and upload of the final resumed clip', async () => {
    let finishAnalysis!: (audio: ReturnType<typeof pcm>) => void;
    installDecoder().mockResolvedValueOnce(pcm(hiss(-46)))
      .mockReturnValueOnce(new Promise(resolve => { finishAnalysis = resolve; }));
    const { provider, emit, onEnd } = setUpProvider();
    await provider.start('ko');
    await vi.advanceTimersByTimeAsync(1000);
    provider.pause();
    await vi.advanceTimersByTimeAsync(0);
    expect(emit).not.toHaveBeenCalled();
    expect(stopTrack).not.toHaveBeenCalled();

    provider.resume();
    await vi.advanceTimersByTimeAsync(1000);
    const finishing = provider.stopAndFlush();
    await vi.advanceTimersByTimeAsync(0);
    expect(onEnd).not.toHaveBeenCalled();
    finishAnalysis(pcm(quietVoicedControl()));
    await finishing;

    expect(emit).toHaveBeenCalledOnce();
    expect(emit).toHaveBeenCalledWith('meeting:audio-stream', expect.objectContaining({ chunkSeq: 2 }));
    expect(onEnd).toHaveBeenCalledOnce();
  });

  it('closes each container, reuses the microphone and sends the final chunk before ending', async () => {
    const { provider, emit, onEnd } = setUpProvider();
    await provider.start('ko');
    await vi.advanceTimersByTimeAsync(2000);
    expect(recorders).toHaveLength(2);
    expect(recorders.every(({ source }) => source === stream)).toBe(true);
    expect(getUserMedia).toHaveBeenCalledOnce();
    expect(provider.onConnected).toHaveBeenCalledOnce();

    await vi.advanceTimersByTimeAsync(1200);
    provider.stop();
    await vi.advanceTimersByTimeAsync(0);
    expect(recorders).toHaveLength(2);
    expect(emit.mock.calls.map(([, payload]) => payload)).toMatchObject([
      { sessionId: 'test-session', chunkSeq: 1, clientDurationMs: 2000, mimeType: 'audio/webm' },
      { sessionId: 'test-session', chunkSeq: 2, clientDurationMs: 1200, mimeType: 'audio/webm' },
    ]);
    expect(onEnd).toHaveBeenCalledOnce();
    expect(onEnd.mock.invocationCallOrder[0]).toBeGreaterThan(emit.mock.invocationCallOrder[1] ?? Number.POSITIVE_INFINITY);
    expect(stopTrack).toHaveBeenCalledOnce();
  });

  it('uses four-second chunks when the backend does not specify an interval', async () => {
    const provider = new BackendMeetingAudioStreamProvider(0);
    const emit = vi.fn(() => true);
    provider.setSessionId('test-session');
    provider.setEmit(emit);
    await provider.start('ko');
    await vi.advanceTimersByTimeAsync(3999);
    expect(emit).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1);
    expect(emit).toHaveBeenCalledOnce();
    expect(emit).toHaveBeenCalledWith('meeting:audio-stream', expect.objectContaining({ clientDurationMs: 4000 }));
    provider.stop();
    await vi.advanceTimersByTimeAsync(0);
  });

  it('flushes the active chunk on pause and waits for its stop event when resuming immediately', async () => {
    const { provider, emit } = setUpProvider();
    await provider.start('ko');
    await vi.advanceTimersByTimeAsync(1000);
    provider.pause();
    await vi.advanceTimersByTimeAsync(3000);
    expect(recorders).toHaveLength(1);
    expect(emit).toHaveBeenCalledOnce();
    expect(stopTrack).not.toHaveBeenCalled();

    provider.resume();
    expect(recorders).toHaveLength(2);
    await vi.advanceTimersByTimeAsync(1000);
    provider.pause();
    provider.resume();
    expect(recorders).toHaveLength(2);
    await vi.advanceTimersByTimeAsync(0);
    expect(recorders).toHaveLength(3);
    expect(emit).toHaveBeenCalledTimes(2);
    provider.stop();
    await vi.advanceTimersByTimeAsync(0);
    expect(stopTrack).toHaveBeenCalledOnce();
  });

  it('closes a microphone that arrives after the session has stopped', async () => {
    let resolveMicrophone: (value: typeof stream) => void = () => {};
    getUserMedia.mockImplementationOnce(() => new Promise((resolve) => {
      resolveMicrophone = resolve;
    }));
    const { provider, emit } = setUpProvider();
    const starting = provider.start('ko');
    provider.stop();
    resolveMicrophone(stream);
    await starting;

    expect(recorders).toHaveLength(0);
    expect(emit).not.toHaveBeenCalled();
    expect(stopTrack).toHaveBeenCalledOnce();
  });

  it('finishes the current file before switching a shared microphone to the next speaker', async () => {
    const { provider, emit } = setUpProvider();
    provider.setRecordingSpeaker('서연');
    await provider.start('ko');
    provider.setRecordingSpeaker('민호');
    await vi.advanceTimersByTimeAsync(0);
    const stopping = provider.stopAndFlush();
    await vi.advanceTimersByTimeAsync(0);
    await stopping;
    expect(emit.mock.calls.map(([, payload]) => (payload as { recordingSpeaker: string }).recordingSpeaker))
      .toEqual(['서연', '민호']);
  });

  it('keeps the last chunk and its source ID until an acknowledged retry', async () => {
    const emit = vi.fn((_event: string, _payload: unknown): Promise<boolean> => Promise.resolve(true));
    const provider = new BackendMeetingAudioStreamProvider(2);
    provider.setSessionId('test-session');
    provider.setEmit(emit);
    provider.onEnd = vi.fn();
    await provider.start('ko');

    let acknowledge!: (accepted: boolean) => void;
    emit.mockReturnValueOnce(new Promise(resolve => { acknowledge = resolve; }));
    const first = provider.stopAndFlush();
    const rejected = expect(first).rejects.toThrow('음성 전송 확인');
    await vi.advanceTimersByTimeAsync(0);
    expect(emit).toHaveBeenCalledTimes(1);
    expect(provider.onEnd).not.toHaveBeenCalled();
    acknowledge(false);
    await rejected;

    await provider.stopAndFlush();
    const sent = emit.mock.calls.map(([, payload]) => payload);
    expect(sent[0]).toEqual(expect.objectContaining({ sourceId: expect.any(String), chunkSeq: 1, retransmit: false }));
    expect(sent[1]).toEqual({ ...(sent[0] as object), retransmit: true });
    expect(provider.onEnd).toHaveBeenCalledOnce();
  });

  it('backs off a busy chunk and keeps its contents and order when another chunk arrives during final flush', async () => {
    const { provider, emit, onEnd } = setUpProvider();
    emit.mockImplementationOnce(() => { throw new MeetingAudioQueueBusyError('audio_queue_full'); });
    await provider.start('ko');
    await vi.advanceTimersByTimeAsync(2_000);
    expect(emit).toHaveBeenCalledTimes(1);

    const stopping = provider.stopAndFlush();
    await vi.advanceTimersByTimeAsync(249);
    expect(onEnd).not.toHaveBeenCalled();
    expect(emit).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(1);
    await stopping;

    const sent = emit.mock.calls.map(([, payload]) => payload as { sourceId: string; chunkSeq: number; audio: string });
    expect(sent[0]).toEqual(expect.objectContaining({ chunkSeq: 1, retransmit: false }));
    expect(sent[1]).toEqual({ ...sent[0], retransmit: true });
    expect(sent[2]).toEqual(expect.objectContaining({ sourceId: sent[0]?.sourceId, chunkSeq: 2, retransmit: false }));
    expect(sent[2]?.audio).not.toBe(sent[0]?.audio);
    expect(onEnd).toHaveBeenCalledOnce();
  });

  it('stops retrying after the bounded backoff without dropping the final unaccepted chunk', async () => {
    const { provider, emit, onEnd } = setUpProvider();
    emit.mockImplementation(() => { throw new MeetingAudioQueueBusyError('audio_host_queue_full'); });
    await provider.start('ko');
    const rejected = expect(provider.stopAndFlush()).rejects.toBeInstanceOf(MeetingAudioQueueBusyError);
    await vi.advanceTimersByTimeAsync(1_749);
    expect(emit).toHaveBeenCalledTimes(3);
    await vi.advanceTimersByTimeAsync(1);
    await rejected;
    expect(emit).toHaveBeenCalledTimes(4);
    expect(onEnd).not.toHaveBeenCalled();

    const firstPayload = emit.mock.calls[0]?.[1] as object;
    emit.mockImplementation(() => true);
    await provider.stopAndFlush();
    expect(emit.mock.calls[4]?.[1]).toEqual({ ...firstPayload, retransmit: true });
    expect(onEnd).toHaveBeenCalledOnce();
  });
});
