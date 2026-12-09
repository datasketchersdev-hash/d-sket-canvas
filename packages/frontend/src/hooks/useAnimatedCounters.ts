/**
 * useAnimatedCounters — 여러 카운터를 한 번에 애니메이션하는 배열 훅
 *
 * #872: Landing.tsx에서 useAnimatedCounter 3중 인스턴스화 패턴을 단일 훅으로 통합.
 * React hooks 규칙(조건부/반복 호출 금지)을 준수하기 위해
 * 단일 useEffect + useRef 배열로 구현합니다.
 *
 * @param entries - 각 카운터의 목표값과 duration 배열
 * @param startOnVisible - true이면 start()를 직접 호출해야 시작 (scroll reveal 연동)
 */

import { useState, useCallback, useEffect, useRef } from 'react';

export interface AnimatedCounterEntry {
  end: number;
  duration?: number;
}

export interface AnimatedCountersResult {
  counts: number[];
  start: () => void;
}

export function useAnimatedCounters(
  entries: AnimatedCounterEntry[],
  startOnVisible = false,
): AnimatedCountersResult {
  const [counts, setCounts] = useState<number[]>(() => entries.map(() => 0));
  const [started, setStarted] = useState(!startOnVisible);
  const rafRefs = useRef<number[]>([]);

  const start = useCallback(() => setStarted(true), []);

  useEffect(() => {
    if (!started) return;

    // Cancel any running animations
    rafRefs.current.forEach(cancelAnimationFrame);
    rafRefs.current = [];

    const startTime = performance.now();

    entries.forEach((entry, i) => {
      const duration = entry.duration ?? 1800;

      function tick(now: number) {
        const elapsed = now - startTime;
        const progress = Math.min(elapsed / duration, 1);
        // easeOutCubic
        const eased = 1 - Math.pow(1 - progress, 3);
        setCounts((prev) => {
          const next = [...prev];
          next[i] = Math.floor(eased * entry.end);
          return next;
        });
        if (progress < 1) {
          rafRefs.current[i] = requestAnimationFrame(tick);
        }
      }

      rafRefs.current[i] = requestAnimationFrame(tick);
    });

    return () => {
      rafRefs.current.forEach(cancelAnimationFrame);
      rafRefs.current = [];
    };
    // entries는 참조 안정성이 없으므로 직렬화 키로 비교
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [started, entries.map((e) => `${e.end}:${e.duration}`).join(',')]);

  return { counts, start };
}
