/**
 * useSwipeDismiss
 * Swipe-down-to-dismiss gesture for bottom sheets and dialogs.
 *
 * Returns swipe state, a ref for the sheet element, and touch event handlers.
 * Caller is responsible for applying the translateY transform and calling onDismiss
 * (e.g. via a hidden Radix Close button click) when the gesture threshold is exceeded.
 *
 * Thresholds:
 *  - DISMISS_THRESHOLD_PX   : absolute pixel distance before dismiss fires
 *  - DISMISS_THRESHOLD_RATIO: fraction of sheet height before dismiss fires
 *  - VELOCITY_THRESHOLD_PX_MS: minimum swipe velocity (px/ms) to trigger dismiss
 */

import { useState, useRef, useCallback } from 'react';

export const DISMISS_THRESHOLD_PX = 150;
export const DISMISS_THRESHOLD_RATIO = 0.4;
export const VELOCITY_THRESHOLD_PX_MS = 0.5;

export interface UseSwipeDismissOptions {
  /** Called when swipe crosses the dismiss threshold */
  onDismiss: () => void;
  /**
   * Optional external ref for the sheet element. When provided, the hook uses it
   * to measure the sheet height (and does not create its own sheetRef).
   * Useful when the caller already owns a sheetRef for other purposes (e.g. focus management).
   */
  sheetRef?: React.RefObject<HTMLDivElement>;
}

export interface UseSwipeDismissReturn {
  /** Current vertical swipe offset in pixels (≥ 0) */
  swipeY: number;
  /** True while the user's finger is actively dragging */
  isSwiping: boolean;
  /** Ref to attach to the sheet root element — either the passed-in ref or an internal one */
  sheetRef: React.RefObject<HTMLDivElement>;
  handleTouchStart: (e: React.TouchEvent) => void;
  handleTouchMove: (e: React.TouchEvent) => void;
  handleTouchEnd: (e: React.TouchEvent) => void;
}

export function useSwipeDismiss({ onDismiss, sheetRef: externalSheetRef }: UseSwipeDismissOptions): UseSwipeDismissReturn {
  const [swipeY, setSwipeY] = useState(0);
  const [isSwiping, setIsSwiping] = useState(false);
  const touchStartRef = useRef<{ y: number; time: number } | null>(null);
  const internalSheetRef = useRef<HTMLDivElement>(null);
  const sheetRef = externalSheetRef ?? internalSheetRef;

  const handleTouchStart = useCallback((e: React.TouchEvent) => {
    if (!e.touches[0]) return;
    touchStartRef.current = { y: e.touches[0].clientY, time: Date.now() };
  }, []);

  const handleTouchMove = useCallback((e: React.TouchEvent) => {
    if (!touchStartRef.current || !e.touches[0]) return;
    const deltaY = e.touches[0].clientY - touchStartRef.current.y;
    if (deltaY > 0) {
      setSwipeY(deltaY);
      setIsSwiping(true);
    }
  }, []);

  const handleTouchEnd = useCallback(
    (e: React.TouchEvent) => {
      if (!touchStartRef.current || !e.changedTouches[0]) return;
      const endY = e.changedTouches[0].clientY;
      const deltaY = endY - touchStartRef.current.y;
      const deltaTime = Math.max(Date.now() - touchStartRef.current.time, 1);
      const velocity = deltaY / deltaTime;

      const sheetHeight = sheetRef.current?.offsetHeight ?? 0;
      const shouldDismiss =
        deltaY > DISMISS_THRESHOLD_PX ||
        deltaY > sheetHeight * DISMISS_THRESHOLD_RATIO ||
        velocity > VELOCITY_THRESHOLD_PX_MS;

      touchStartRef.current = null;

      if (shouldDismiss) {
        setSwipeY(sheetHeight || 600);
        // Brief delay so the swipe-off animation is visible before Radix closes
        setTimeout(() => onDismiss(), 50);
      } else {
        setIsSwiping(false);
        setSwipeY(0);
      }
    },
    [onDismiss]
  );

  return { swipeY, isSwiping, sheetRef, handleTouchStart, handleTouchMove, handleTouchEnd };
}
