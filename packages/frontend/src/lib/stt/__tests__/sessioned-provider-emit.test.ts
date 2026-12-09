/**
 * configureSessionedProviderEmit Tests — EPIC #1312 B-3
 *
 * 검증:
 * 1. sid 없으면 no-op (provider 메서드 호출 안 됨)
 * 2. provider.setSessionId / provider.setEmit 호출
 * 3. emit ref가 null이면 false 반환 + 경고 로그
 * 4. emit 정상 호출 → emitter 결과 그대로 반환
 * 5. emitter 예외 시 false 반환
 */

import { describe, it, expect, vi } from 'vitest';
import { configureSessionedProviderEmit, emitMeetingWithAck } from '../sessioned-provider-emit';
import { MeetingAudioLimitError, MeetingAudioQueueBusyError } from '../meeting-audio-recorder';
import type { STTProvider } from '../stt-provider.interface';

function makeProvider() {
  return {
    isSupported: true,
    start: vi.fn(),
    stop: vi.fn(),
    pause: vi.fn(),
    resume: vi.fn(),
    setSessionId: vi.fn(),
    setEmit: vi.fn(),
    onResult: null,
    onEnd: null,
    onError: null,
    onConnected: null,
  } as unknown as STTProvider & { setSessionId: ReturnType<typeof vi.fn>; setEmit: ReturnType<typeof vi.fn> };
}

describe('configureSessionedProviderEmit', () => {
  it('sid가 null이면 no-op', () => {
    const provider = makeProvider();
    configureSessionedProviderEmit({
      provider,
      sid: null,
      emitWsRef: { current: null },
    });
    expect(provider.setSessionId).not.toHaveBeenCalled();
    expect(provider.setEmit).not.toHaveBeenCalled();
  });

  it('sid 있으면 provider.setSessionId / setEmit 호출', () => {
    const provider = makeProvider();
    configureSessionedProviderEmit({
      provider,
      sid: 'sess-1',
      emitWsRef: { current: vi.fn(() => true) as never },
    });
    expect(provider.setSessionId).toHaveBeenCalledWith('sess-1');
    expect(provider.setEmit).toHaveBeenCalledOnce();
  });

  it('emit fn → emitter null이면 false 반환', () => {
    const provider = makeProvider();
    configureSessionedProviderEmit({
      provider,
      sid: 'sess-1',
      emitWsRef: { current: null },
    });
    // setEmit에 전달된 콜백 추출
    const emitFn = provider.setEmit.mock.calls[0][0] as (event: string, data: unknown) => boolean;
    expect(emitFn('meeting:audio-stream', { sessionId: 'sess-1' })).toBe(false);
  });

  it('emitter 정상 호출 → 결과 그대로 반환', () => {
    const provider = makeProvider();
    const emitter = vi.fn(() => true);
    configureSessionedProviderEmit({
      provider,
      sid: 'sess-1',
      emitWsRef: { current: emitter as never },
    });
    const emitFn = provider.setEmit.mock.calls[0][0] as (event: string, data: unknown) => boolean;
    const result = emitFn('meeting:audio-stream', { sessionId: 'sess-1' });
    expect(emitter).toHaveBeenCalledWith('meeting:audio-stream', { sessionId: 'sess-1' });
    expect(result).toBe(true);
  });

  it('emitter throw → false 반환 (앱 크래시 안 됨)', () => {
    const provider = makeProvider();
    const emitter = vi.fn(() => {
      throw new Error('socket dead');
    });
    configureSessionedProviderEmit({
      provider,
      sid: 'sess-1',
      emitWsRef: { current: emitter as never },
    });
    const emitFn = provider.setEmit.mock.calls[0][0] as (event: string, data: unknown) => boolean;
    expect(emitFn('meeting:join', { sessionId: 'sess-1' })).toBe(false);
  });
});

describe('emitMeetingWithAck', () => {
  function socketWithAck(ack: { success: boolean; error?: string }) {
    return {
      connected: true,
      timeout: vi.fn(() => ({
        emit: (_event: string, _data: unknown, cb: (error: null, ack: object) => void) => cb(null, ack),
      })),
    } as unknown as Parameters<typeof emitMeetingWithAck>[0];
  }

  it.each(['audio_queue_full', 'audio_room_queue_full', 'audio_host_queue_full'])(
    'recognizes explicit audio backpressure %s',
    async error => {
      const socket = socketWithAck({ success: false, error });
      await expect(emitMeetingWithAck(socket, 'meeting:audio-stream', {})).rejects.toBeInstanceOf(MeetingAudioQueueBusyError);
    },
  );

  it.each(['beta_minutes_exhausted', 'beta_meeting_limit'] as const)(
    'surfaces a terminal audio limit without classifying it as queue backpressure (%s)',
    async reason => {
      const socket = socketWithAck({ success: false, error: reason });
      await expect(emitMeetingWithAck(socket, 'meeting:audio-stream', {})).rejects.toEqual(new MeetingAudioLimitError(reason));
    },
  );

  it('does not mark authorization or transcript errors retryable as audio backpressure', async () => {
    const denied = socketWithAck({ success: false, error: 'Meeting access denied' });
    const transcript = socketWithAck({ success: false, error: 'audio_queue_full' });
    await expect(emitMeetingWithAck(denied, 'meeting:audio-stream', {})).resolves.toBe(false);
    await expect(emitMeetingWithAck(transcript, 'meeting:transcript', {})).resolves.toBe(false);
  });
});
