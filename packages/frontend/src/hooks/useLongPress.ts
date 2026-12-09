/**
 * useLongPress — 모바일 길게 누르기 감지 훅
 *
 * ## 동작
 * - touchstart 시 타이머(delay ms) 시작, 위치 저장
 * - touchmove 시 moveThreshold(px) 이상 이동하면 취소
 * - delay 경과 시 onLongPress 콜백 호출 (position + target 전달)
 * - touchend 시 타이머 취소
 * - 진동 피드백: navigator.vibrate?.(50)
 *
 * ## 충돌 방지
 * - useLongPress 핸들러는 capture phase가 아닌 bubble phase에서 동작
 * - useCanvasGestures의 onTouchStartCapture보다 늦게 실행되므로 직접 충돌 없음
 * - 길게 누르기 성공 시 singlePanRef를 null로 리셋하는 책임은 호출자에게 있음
 *   (onLongPress 콜백 내에서 gestureHandlers를 통해 처리)
 */

import { useRef, useCallback, useEffect } from 'react';

export interface UseLongPressOptions {
  /** 길게 누르기 판정 시간 (ms), 기본값: 500 */
  delay?: number;
  /** 이동 허용 범위 (px) — 이 이상 움직이면 롱프레스 취소, 기본값: 10 */
  moveThreshold?: number;
  /** 탭 판정 허용 범위 (px) — 이 이상 움직이면 탭도 취소, 기본값: moveThreshold * 3 */
  tapThreshold?: number;
  /** 길게 누르기 성공 시 콜백 */
  onLongPress: (position: { x: number; y: number }, target: HTMLElement | null) => void;
  /** 짧은 탭(delay 미만 touchend) 시 콜백 (optional) */
  onTap?: (position: { x: number; y: number }, target: HTMLElement | null) => void;
  /** 길게 누르기 시작 시 시각 피드백용 (optional) */
  onStart?: () => void;
  /** 취소 시 (optional) */
  onCancel?: () => void;
}

export interface UseLongPressResult {
  onTouchStart: (e: React.TouchEvent) => void;
  onTouchMove: (e: React.TouchEvent) => void;
  onTouchEnd: (e: React.TouchEvent) => void;
}

export function useLongPress({
  delay = 500,
  moveThreshold = 10,
  tapThreshold,
  onLongPress,
  onTap,
  onStart,
  onCancel,
}: UseLongPressOptions): UseLongPressResult {
  const effectiveTapThreshold = tapThreshold ?? moveThreshold * 3;
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const startPosRef = useRef<{ x: number; y: number } | null>(null);
  const targetRef = useRef<HTMLElement | null>(null);
  const firedRef = useRef(false);
  const cancelledRef = useRef(false);

  const clearTimer = useCallback(() => {
    if (timerRef.current !== null) {
      clearTimeout(timerRef.current);
      timerRef.current = null;
    }
  }, []);

  // #699: clear pending timer on unmount
  useEffect(() => {
    return clearTimer;
  }, [clearTimer]);

  const onTouchStart = useCallback(
    (e: React.TouchEvent) => {
      // 멀티터치는 무시
      if (e.touches.length !== 1) {
        clearTimer();
        startPosRef.current = null;
        return;
      }

      const touch = e.touches.item(0);
      if (!touch) return;
      startPosRef.current = { x: touch.clientX, y: touch.clientY };
      targetRef.current = touch.target as HTMLElement;
      firedRef.current = false;
      cancelledRef.current = false;

      onStart?.();

      timerRef.current = setTimeout(() => {
        if (!startPosRef.current) return;
        firedRef.current = true;

        // 진동 피드백 (지원 시)
        navigator.vibrate?.(50);

        onLongPress(
          { x: startPosRef.current.x, y: startPosRef.current.y },
          targetRef.current
        );

        // 타이머 참조 초기화
        timerRef.current = null;
        startPosRef.current = null;
      }, delay);
    },
    [delay, onLongPress, onStart, clearTimer]
  );

  const onTouchMove = useCallback(
    (e: React.TouchEvent) => {
      if (!startPosRef.current || firedRef.current) return;
      if (e.touches.length !== 1) {
        clearTimer();
        startPosRef.current = null;
        onCancel?.();
        return;
      }

      const touch = e.touches.item(0);
      if (!touch) return;
      const dx = touch.clientX - startPosRef.current.x;
      const dy = touch.clientY - startPosRef.current.y;
      const dist = Math.sqrt(dx * dx + dy * dy);

      if (dist > effectiveTapThreshold) {
        // 탭 범위도 초과 → 완전 취소 (드래그/팬)
        clearTimer();
        startPosRef.current = null;
        cancelledRef.current = true;
        onCancel?.();
      } else if (dist > moveThreshold) {
        // 롱프레스만 취소, 탭은 여전히 가능 (손가락 미세 이동)
        clearTimer();
        onCancel?.();
      }
    },
    [moveThreshold, effectiveTapThreshold, onCancel, clearTimer]
  );

  const onTouchEnd = useCallback(
    (_e: React.TouchEvent) => {
      const wasFired = firedRef.current;
      const wasCancelled = cancelledRef.current;
      const pos = startPosRef.current;
      const tgt = targetRef.current;

      if (!wasFired && !wasCancelled && pos) {
        // 짧은 탭 — 타이머가 발화되지 않았고 드래그로 취소도 안 됨
        clearTimer();
        onTap?.(pos, tgt);
      } else if (!wasFired && !wasCancelled) {
        clearTimer();
        onCancel?.();
      }
      startPosRef.current = null;
      firedRef.current = false;
      cancelledRef.current = false;
    },
    [onTap, onCancel, clearTimer]
  );

  return { onTouchStart, onTouchMove, onTouchEnd };
}

export default useLongPress;
