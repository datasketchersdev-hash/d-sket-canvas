/**
 * useTranscriptDedup — 회의 transcript의 중복 송신 차단 + ms 정규화
 *
 * 회의 STT 결과는 여러 경로(WS push, REST fallback, 로컬 echo)로 동시에 들어올 수 있어
 * 동일 발화를 중복으로 수신하기 쉽다. 8초 슬라이딩 윈도우에서 문장, 구간, 화자로
 * 중복을 차단하고, meetingStore의 `addTranscript`로 위임한다.
 *
 * 추가로 `normalizeMeetingMs`는 wall-clock(Date.now()) → 회의 경과(ms) 변환을 처리한다
 * (외부 STT provider가 timestamp 단위를 다르게 줄 수 있어 안전망).
 *
 * useMeetingSession 분해 1단계 (#1314, EPIC #1312).
 */

import { useCallback, useRef, type RefObject } from 'react';
import type { TranscriptEntry } from '@/store/meetingStore';

/** STT provider가 보고하는 raw transcript 슬라이스 */
export interface PendingTranscript {
  text: string;
  startMs: number;
  endMs: number;
  confidence?: number;
  speakerId?: string | null;
  speakerName?: string | null;
  speakerColor?: string | null;
}

const DEDUP_WINDOW_MS = 8_000;
const ONE_DAY_MS = 24 * 60 * 60 * 1000;

export interface UseTranscriptDedupResult {
  /** wall-clock(>24h)을 회의 경과(ms)로 정규화. NaN/음수는 0으로 클립. */
  normalizeMeetingMs: (value: number) => number;
  /** 중복 검사 후 meetingStore.addTranscript 호출 */
  addTranscriptDeduped: (transcript: PendingTranscript) => void;
  /** 회의 재시작/종료 시 dedup 히스토리 초기화 */
  clearDedupHistory: () => void;
}

export function useTranscriptDedup(
  addTranscript: (entry: TranscriptEntry) => void,
  meetingStartedAtRef: RefObject<number | null>,
): UseTranscriptDedupResult {
  const recentKeysRef = useRef<Set<string>>(new Set());

  const normalizeMeetingMs = useCallback(
    (value: number) => {
      const numeric = Number(value);
      if (!Number.isFinite(numeric)) return 0;
      // STT provider가 wall-clock(Date.now())을 보내면 회의 시작 시각으로 보정.
      if (numeric > ONE_DAY_MS) {
        const meetingStart = meetingStartedAtRef.current;
        return meetingStart
          ? Math.max(0, Math.round(numeric - meetingStart))
          : Math.round(numeric);
      }
      return Math.max(0, Math.round(numeric));
    },
    [meetingStartedAtRef],
  );

  const addTranscriptDeduped = useCallback(
    (transcript: PendingTranscript) => {
      const startMs = normalizeMeetingMs(transcript.startMs);
      const endMs = Math.max(startMs, normalizeMeetingMs(transcript.endMs));
      const trimmed = transcript.text.trim();
      if (!trimmed) return;

      const key = JSON.stringify([trimmed, startMs, endMs, transcript.speakerId ?? transcript.speakerName ?? null]);
      if (recentKeysRef.current.has(key)) return;

      addTranscript({
        id: `transcript-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        text: transcript.text,
        isFinal: true,
        startMs,
        endMs,
        speakerId: transcript.speakerId ?? undefined,
        speakerName: transcript.speakerName ?? undefined,
        speakerColor: transcript.speakerColor ?? undefined,
      });

      recentKeysRef.current.add(key);
      setTimeout(() => {
        recentKeysRef.current.delete(key);
      }, DEDUP_WINDOW_MS);
    },
    [addTranscript, normalizeMeetingMs],
  );

  const clearDedupHistory = useCallback(() => {
    recentKeysRef.current.clear();
  }, []);

  return { normalizeMeetingMs, addTranscriptDeduped, clearDedupHistory };
}
