/**
 * useTranscriptDedup Tests — EPIC #1312 B-1
 *
 * 검증:
 * 1. normalizeMeetingMs — NaN/음수/wall-clock 변환
 * 2. addTranscriptDeduped — 첫 호출 → addTranscript 호출
 * 3. addTranscriptDeduped — 중복 키 → 무시
 * 4. addTranscriptDeduped — 빈 text → 무시
 * 5. clearDedupHistory → 같은 키 다시 송신 가능
 * 6. 8s 슬라이딩 윈도우 — setTimeout으로 키 만료 확인
 */

import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { renderHook, act } from '@testing-library/react';
import { useTranscriptDedup } from '../useTranscriptDedup';
import type { RefObject } from 'react';

function makeMeetingRef(startedAt: number | null = null): RefObject<number | null> {
  const ref = { current: startedAt };
  return ref as RefObject<number | null>;
}

describe('useTranscriptDedup', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('normalizeMeetingMs — NaN → 0', () => {
    const add = vi.fn();
    const { result } = renderHook(() => useTranscriptDedup(add, makeMeetingRef(null)));
    expect(result.current.normalizeMeetingMs(NaN)).toBe(0);
    expect(result.current.normalizeMeetingMs(Number.POSITIVE_INFINITY)).toBe(0);
  });

  it('normalizeMeetingMs — 음수는 0으로 클립', () => {
    const add = vi.fn();
    const { result } = renderHook(() => useTranscriptDedup(add, makeMeetingRef(null)));
    expect(result.current.normalizeMeetingMs(-1000)).toBe(0);
  });

  it('normalizeMeetingMs — wall-clock(>24h)를 회의 시작 기준으로 변환', () => {
    const add = vi.fn();
    const meetingStart = 1_000_000_000_000; // 어떤 epoch ms
    const { result } = renderHook(() =>
      useTranscriptDedup(add, makeMeetingRef(meetingStart)),
    );
    const wallClock = meetingStart + 5_000;
    expect(result.current.normalizeMeetingMs(wallClock)).toBe(5_000);
  });

  it('addTranscriptDeduped — 신규 transcript는 addTranscript 호출', () => {
    const add = vi.fn();
    const { result } = renderHook(() => useTranscriptDedup(add, makeMeetingRef(null)));
    act(() =>
      result.current.addTranscriptDeduped({ text: '안녕', startMs: 100, endMs: 200 }),
    );
    expect(add).toHaveBeenCalledOnce();
    expect(add.mock.calls[0][0]).toMatchObject({
      text: '안녕',
      isFinal: true,
      startMs: 100,
      endMs: 200,
    });
  });

  it('addTranscriptDeduped — 동일 키 두 번째 호출은 차단', () => {
    const add = vi.fn();
    const { result } = renderHook(() => useTranscriptDedup(add, makeMeetingRef(null)));
    act(() =>
      result.current.addTranscriptDeduped({ text: '같은말', startMs: 100, endMs: 200 }),
    );
    act(() =>
      result.current.addTranscriptDeduped({ text: '같은말', startMs: 100, endMs: 200 }),
    );
    expect(add).toHaveBeenCalledOnce();
  });

  it('addTranscriptDeduped — 빈/공백 text 무시', () => {
    const add = vi.fn();
    const { result } = renderHook(() => useTranscriptDedup(add, makeMeetingRef(null)));
    act(() => result.current.addTranscriptDeduped({ text: '', startMs: 0, endMs: 0 }));
    act(() => result.current.addTranscriptDeduped({ text: '   ', startMs: 0, endMs: 0 }));
    expect(add).not.toHaveBeenCalled();
  });

  it('keeps speaker metadata when different people say the same thing at the same time', () => {
    const add = vi.fn();
    const { result } = renderHook(() => useTranscriptDedup(add, makeMeetingRef(null)));
    const utterance = { text: '네', startMs: 100, endMs: 200 };
    act(() => {
      result.current.addTranscriptDeduped({ ...utterance, speakerId: 'a', speakerName: '화자 A' });
      result.current.addTranscriptDeduped({ ...utterance, speakerId: 'b', speakerName: '화자 B' });
      result.current.addTranscriptDeduped({ ...utterance, speakerId: 'a', speakerName: '화자 A' });
    });

    expect(add).toHaveBeenCalledTimes(2);
    expect(add.mock.calls.map(([entry]) => [entry.speakerId, entry.speakerName])).toEqual([
      ['a', '화자 A'],
      ['b', '화자 B'],
    ]);
  });

  it('clearDedupHistory → 같은 키 다시 송신 가능', () => {
    const add = vi.fn();
    const { result } = renderHook(() => useTranscriptDedup(add, makeMeetingRef(null)));
    act(() =>
      result.current.addTranscriptDeduped({ text: 'a', startMs: 0, endMs: 0 }),
    );
    act(() => result.current.clearDedupHistory());
    act(() =>
      result.current.addTranscriptDeduped({ text: 'a', startMs: 0, endMs: 0 }),
    );
    expect(add).toHaveBeenCalledTimes(2);
  });

  it('8s 윈도우 — 8초 후 같은 키 재송신 허용', () => {
    const add = vi.fn();
    const { result } = renderHook(() => useTranscriptDedup(add, makeMeetingRef(null)));
    act(() =>
      result.current.addTranscriptDeduped({ text: 'b', startMs: 0, endMs: 0 }),
    );
    act(() => {
      vi.advanceTimersByTime(8_000);
    });
    act(() =>
      result.current.addTranscriptDeduped({ text: 'b', startMs: 0, endMs: 0 }),
    );
    expect(add).toHaveBeenCalledTimes(2);
  });
});
