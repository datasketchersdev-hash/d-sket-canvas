import { useRef, useCallback } from 'react';

/**
 * useTouchDoubleTap — 모바일 더블탭 감지 훅 (UX-001)
 *
 * 300ms 이내 두 번 탭하면 callback 호출.
 * onDoubleClick과 함께 사용해 데스크탑(더블클릭) + 모바일(더블탭) 모두 편집 진입 지원.
 *
 * @example
 * const handleDoubleTap = useTouchDoubleTap(() => setIsEditing(true));
 * <div onDoubleClick={handleDoubleClick} onTouchEnd={handleDoubleTap} />
 */
export function useTouchDoubleTap(
  callback: () => void,
  threshold = 300
): (e: React.TouchEvent) => void {
  const lastTapRef = useRef<number>(0);

  return useCallback(
    (e: React.TouchEvent) => {
      // 멀티터치(핀치/줌)는 무시
      if (e.touches.length > 0) return;

      const now = Date.now();
      const elapsed = now - lastTapRef.current;

      if (elapsed < threshold && elapsed > 0) {
        e.preventDefault(); // 줌인 기본 동작 방지
        callback();
        lastTapRef.current = 0; // 3탭 방지
      } else {
        lastTapRef.current = now;
      }
    },
    [callback, threshold]
  );
}

export default useTouchDoubleTap;
