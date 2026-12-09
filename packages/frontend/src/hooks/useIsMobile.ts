/**
 * useIsMobile — shared mobile breakpoint hook
 *
 * Consolidates the various mobile detection patterns scattered across
 * Dialog.tsx, CommentPanel.tsx, useMobileGestureHandlers, etc.
 *
 * Uses matchMedia for proper resize/orientation change handling.
 * Default breakpoint: 768px (tailwind `md`).
 */

import { useState, useEffect } from 'react';

const MOBILE_BREAKPOINT = '(max-width: 767px)';

export function useIsMobile(): boolean {
  const [isMobile, setIsMobile] = useState(() => {
    if (typeof window === 'undefined') return false;
    return window.matchMedia(MOBILE_BREAKPOINT).matches;
  });

  useEffect(() => {
    const mql = window.matchMedia(MOBILE_BREAKPOINT);
    const handler = (e: MediaQueryListEvent) => setIsMobile(e.matches);
    mql.addEventListener('change', handler);
    setIsMobile(mql.matches);
    return () => mql.removeEventListener('change', handler);
  }, []);

  return isMobile;
}
