import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { WhisperSTTProvider } from '../whisper-provider';
import { MeetingAudioLimitError, MeetingAudioQueueBusyError, type MeetingAudioChunk } from '../meeting-audio-recorder';

vi.mock('@/lib/api/client', () => ({
  getAccessToken: vi.fn(() => 'test-token'),
}));

describe('WhisperSTTProvider', () => {
  const originalFetch = globalThis.fetch;
  class TestWhisper extends WhisperSTTProvider {
    submit(blob: Blob) {
      const chunk: MeetingAudioChunk = {
        sessionId: 'session-1', sourceId: 'mic-one', chunkSeq: 1, blob,
        language: 'ko', clientCapturedAt: Date.now() - 2000, clientDurationMs: 2000, retransmit: false,
      };
      return this.upload(chunk);
    }
  }

  beforeEach(() => {
    vi.clearAllMocks();
    Object.defineProperty(globalThis, 'fetch', {
      configurable: true,
      value: vi.fn().mockResolvedValue({
        ok: true,
        json: vi.fn().mockResolvedValue({ jobId: 'job-1', status: 'queued' }),
      }),
    });
  });

  afterEach(() => {
    Object.defineProperty(globalThis, 'fetch', {
      configurable: true,
      value: originalFetch,
    });
  });

  it('uploads audio chunks with ingest metadata and waits for async transcript events', async () => {
    const provider = new TestWhisper(2);
    provider.onResult = vi.fn();

    await provider.submit(new Blob(['audio'], { type: 'audio/webm' }));

    expect(fetch).toHaveBeenCalledWith(
      expect.stringContaining('/meeting/session-1/audio'),
      expect.objectContaining({
        method: 'POST',
        headers: { Authorization: 'Bearer test-token' },
        body: expect.any(FormData),
      }),
    );

    const body = vi.mocked(fetch).mock.calls[0]?.[1]?.body as FormData;
    expect(body.get('voiceChunkSeq')).toBe('1');
    expect(body.get('sourceId')).toBe('mic-one');
    expect(body.get('clientCapturedAt')).toEqual(expect.any(String));
    expect(body.get('clientDurationMs')).toEqual(expect.any(String));
    expect(body.get('mimeType')).toBe('audio/webm');
    expect(body.get('providerHint')).toBe('whisper-rest');
    expect(body.get('retransmit')).toBe('false');
    expect(provider.onResult).not.toHaveBeenCalled();
  });

  it('does not treat skipped chunks as provider failures', async () => {
    vi.mocked(fetch).mockResolvedValueOnce({
      ok: true,
      json: vi.fn().mockResolvedValue({ jobId: '', status: 'skipped', reason: 'chunk_too_small' }),
    } as never);
    const provider = new TestWhisper(2);
    provider.onError = vi.fn();

    await provider.submit(new Blob(['x'], { type: 'audio/webm' }));

    expect(provider.onError).not.toHaveBeenCalled();
  });

  it('recognizes explicit REST audio queue backpressure', async () => {
    vi.mocked(fetch).mockResolvedValueOnce({
      ok: true,
      json: vi.fn().mockResolvedValue({ jobId: '', status: 'rejected', reason: 'audio_host_queue_full' }),
    } as never);
    const provider = new TestWhisper(2);
    await expect(provider.submit(new Blob(['audio'], { type: 'audio/webm' })))
      .rejects.toBeInstanceOf(MeetingAudioQueueBusyError);
  });

  it('propagates a terminal beta limit from a successful REST transport response', async () => {
    vi.mocked(fetch).mockResolvedValueOnce({
      ok: true,
      json: vi.fn().mockResolvedValue({ jobId: '', status: 'rejected', reason: 'beta_minutes_exhausted' }),
    } as never);
    const provider = new TestWhisper(2);
    await expect(provider.submit(new Blob(['audio'], { type: 'audio/webm' })))
      .rejects.toEqual(new MeetingAudioLimitError('beta_minutes_exhausted'));
  });

  it('does not abort an in-flight upload when stop is called for final chunk flush', async () => {
    let signal: AbortSignal | undefined;
    let resolveFetch: (response: Response) => void = () => {};
    vi.mocked(fetch).mockImplementationOnce((_url, init) => {
      signal = init?.signal as AbortSignal | undefined;
      return new Promise<Response>((resolve) => {
        resolveFetch = resolve;
      });
    });
    const provider = new TestWhisper(2);
    const upload = provider.submit(new Blob(['final-audio'], { type: 'audio/webm' }));

    provider.stop();

    expect(signal?.aborted).toBe(false);

    resolveFetch({
      ok: true,
      json: vi.fn().mockResolvedValue({ jobId: 'job-final', status: 'queued' }),
    } as unknown as Response);
    await upload;
  });
});
