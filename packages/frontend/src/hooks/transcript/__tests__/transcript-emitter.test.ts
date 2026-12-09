/**
 * transcript-emitter Tests — EPIC #1314 B-3 step 2
 *
 * 검증:
 * 1. send — emit 성공 시 REST 미호출
 * 2. send — emit 실패 시 REST fallback
 * 3. send — emit null이면 false 처리
 * 4. queue — 적재만, FIFO drop on overflow
 * 5. flush — 큐 비우고 전부 send
 * 6. confidence 미지정 시 송신 시 1.0 폴백
 */

import { describe, it, expect, vi, beforeEach } from 'vitest';
import type { RefObject } from 'react';
import { createTranscriptEmitter } from '../transcript-emitter';
import { loggers } from '@/lib/logger';
import type { PendingTranscript } from '../useTranscriptDedup';
import type { UseWebSocketReturn } from '@/hooks/useWebSocket';

const { restMock } = vi.hoisted(() => ({ restMock: vi.fn(() => Promise.resolve()) }));
vi.mock('@/lib/api/ai', () => ({ meetingApi: { addTranscript: restMock } }));

function makeRef<T>(value: T): RefObject<T> {
  return { current: value } as RefObject<T>;
}

function makePayload(text = 'hello', confidence?: number): PendingTranscript {
  return {
    text,
    startMs: 0,
    endMs: 100,
    confidence,
  };
}

describe('createTranscriptEmitter', () => {
  beforeEach(() => {
    restMock.mockReset();
    restMock.mockResolvedValue(undefined);
  });

  it('send — emit 성공 시 REST 미호출', () => {
    const emit = vi.fn(() => true) as unknown as UseWebSocketReturn['emit'];
    const emitter = createTranscriptEmitter({
      emitWsRef: makeRef(emit),
      mindmapModeRef: makeRef(true),
      pendingTranscriptsRef: makeRef<PendingTranscript[]>([]),
    });
    const transcript = makePayload('hello', 0.93);
    emitter.send('s1', transcript);
    expect(emit).toHaveBeenCalledWith('meeting:transcript', {
      sessionId: 's1',
      transcript,
      mindmapMode: true,
    });
    expect(restMock).not.toHaveBeenCalled();
  });

  it('send — emit 실패 시 REST fallback 호출', () => {
    const emit = vi.fn(() => false) as unknown as UseWebSocketReturn['emit'];
    const emitter = createTranscriptEmitter({
      emitWsRef: makeRef(emit),
      mindmapModeRef: makeRef(true),
      pendingTranscriptsRef: makeRef<PendingTranscript[]>([]),
    });
    emitter.send('s1', makePayload('hi', 0.9));
    expect(restMock).toHaveBeenCalledWith('s1', expect.objectContaining({
      text: 'hi',
      confidence: 0.9,
      mindmapMode: true,
    }));
  });

  it('send — emitWsRef.current=null이면 REST fallback', () => {
    const emitter = createTranscriptEmitter({
      emitWsRef: makeRef<UseWebSocketReturn['emit'] | null>(null),
      mindmapModeRef: makeRef(false),
      pendingTranscriptsRef: makeRef<PendingTranscript[]>([]),
    });
    emitter.send('s1', makePayload());
    expect(restMock).toHaveBeenCalledOnce();
  });

  it('logs a rejected REST fallback', async () => {
    const error = new Error('Network error');
    restMock.mockRejectedValueOnce(error);
    const logError = vi.spyOn(loggers.meeting, 'error').mockImplementation(() => {});
    try {
      const emitter = createTranscriptEmitter({
        emitWsRef: makeRef<UseWebSocketReturn['emit'] | null>(null),
        mindmapModeRef: makeRef(false),
        pendingTranscriptsRef: makeRef<PendingTranscript[]>([]),
      });
      emitter.send('s1', makePayload());
      await vi.waitFor(() => {
        expect(logError).toHaveBeenCalledWith(expect.stringContaining('transcript delivery failed'), error);
      });
    } finally {
      logError.mockRestore();
    }
  });

  it('waits for server acknowledgement before letting the meeting end', async () => {
    let acknowledge!: (result: boolean) => void;
    const sendWithAck = vi.fn(() => new Promise<boolean>(resolve => { acknowledge = resolve; }));
    const emitter = createTranscriptEmitter({
      emitWsRef: makeRef<UseWebSocketReturn['emit'] | null>(null),
      mindmapModeRef: makeRef(false),
      pendingTranscriptsRef: makeRef<PendingTranscript[]>([]),
      sendWithAck,
    });
    const done = vi.fn();
    emitter.send('s1', makePayload());
    const delivered = emitter.waitForDelivery().then(done);
    await Promise.resolve();
    expect(done).not.toHaveBeenCalled();
    acknowledge(true);
    await delivered;
    expect(done).toHaveBeenCalledOnce();
    expect(restMock).not.toHaveBeenCalled();
  });

  it('send — confidence 미지정 시 1.0 폴백 (wire format 필수)', () => {
    const emit = vi.fn(() => true) as unknown as UseWebSocketReturn['emit'];
    const emitter = createTranscriptEmitter({
      emitWsRef: makeRef(emit),
      mindmapModeRef: makeRef(false),
      pendingTranscriptsRef: makeRef<PendingTranscript[]>([]),
    });
    emitter.send('s1', makePayload('x')); // confidence undefined
    const payload = (emit as unknown as ReturnType<typeof vi.fn>).mock.calls[0][1] as {
      transcript: { confidence: number };
    };
    expect(payload.transcript.confidence).toBe(1);
  });

  it('queue — FIFO drop on queueLimit overflow', () => {
    const buf: PendingTranscript[] = [];
    const emitter = createTranscriptEmitter({
      emitWsRef: makeRef(vi.fn(() => true) as unknown as UseWebSocketReturn['emit']),
      mindmapModeRef: makeRef(false),
      pendingTranscriptsRef: makeRef(buf),
      queueLimit: 2,
    });
    emitter.queue(makePayload('a'));
    emitter.queue(makePayload('b'));
    emitter.queue(makePayload('c')); // 'a' drop
    expect(buf.map((p) => p.text)).toEqual(['b', 'c']);
  });

  it('flush — 큐 비우고 sessionId로 전부 송신', () => {
    const buf: PendingTranscript[] = [makePayload('a'), makePayload('b')];
    const emit = vi.fn(() => true) as unknown as UseWebSocketReturn['emit'];
    const emitter = createTranscriptEmitter({
      emitWsRef: makeRef(emit),
      mindmapModeRef: makeRef(false),
      pendingTranscriptsRef: makeRef(buf),
    });
    emitter.flush('s1');
    expect(emit).toHaveBeenCalledTimes(2);
    expect(buf).toEqual([]);
  });
});
