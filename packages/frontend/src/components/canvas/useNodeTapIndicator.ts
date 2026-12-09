import { useEffect, useRef, useMemo } from 'react';

const AUTO_DISMISS_MS = 2500;
const HALF = 22;
const OFFSET_Y = 48;

export function useNodeTapIndicator(
  position: { x: number; y: number },
  onDismiss: () => void,
) {
  const btnRef = useRef<HTMLButtonElement>(null);

  // 자동 해제
  useEffect(() => {
    const t = setTimeout(onDismiss, AUTO_DISMISS_MS);
    return () => clearTimeout(t);
  }, [onDismiss]);

  // 외부 탭/클릭 시 해제
  useEffect(() => {
    const handle = (e: TouchEvent | MouseEvent) => {
      if (btnRef.current && !btnRef.current.contains(e.target as Node)) {
        onDismiss();
      }
    };
    document.addEventListener('touchstart', handle, { capture: true, passive: true });
    document.addEventListener('mousedown', handle, { capture: true });
    return () => {
      document.removeEventListener('touchstart', handle, true);
      document.removeEventListener('mousedown', handle, true);
    };
  }, [onDismiss]);

  // 화면 밖 방지
  const { left, top } = useMemo(
    () => ({
      left: Math.max(HALF, Math.min(position.x - HALF, window.innerWidth - HALF)),
      top: Math.max(HALF, position.y - OFFSET_Y),
    }),
    [position.x, position.y],
  );

  return { btnRef, left, top };
}
