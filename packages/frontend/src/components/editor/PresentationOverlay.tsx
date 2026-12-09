/**
 * PresentationOverlay — HUD for presentation mode (#1024)
 *
 * Shows slide counter, navigation arrows, and exit button.
 * Appears as a floating bar at the bottom of the fullscreen canvas.
 * Auto-hides after 3 seconds of inactivity, reappears on mouse move.
 */

import { memo, useState, useEffect, useRef } from 'react';
import { ChevronLeft, ChevronRight, X, Presentation } from 'lucide-react';
import { cn } from '@/lib/utils';

interface PresentationOverlayProps {
  currentIndex: number;
  totalSlides: number;
  onNext: () => void;
  onPrev: () => void;
  onExit: () => void;
}

const AUTO_HIDE_MS = 3000;

export const PresentationOverlay = memo(function PresentationOverlay({
  currentIndex,
  totalSlides,
  onNext,
  onPrev,
  onExit,
}: PresentationOverlayProps) {
  const [visible, setVisible] = useState(true);
  const hideTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Auto-hide after inactivity
  useEffect(() => {
    const resetTimer = () => {
      setVisible(true);
      if (hideTimer.current) clearTimeout(hideTimer.current);
      hideTimer.current = setTimeout(() => setVisible(false), AUTO_HIDE_MS);
    };

    resetTimer();
    document.addEventListener('mousemove', resetTimer);
    document.addEventListener('touchstart', resetTimer);

    return () => {
      if (hideTimer.current) clearTimeout(hideTimer.current);
      document.removeEventListener('mousemove', resetTimer);
      document.removeEventListener('touchstart', resetTimer);
    };
  }, []);

  const isFirst = currentIndex === 0;
  const isLast = currentIndex >= totalSlides - 1;

  return (
    <div
      className={cn(
        'fixed bottom-6 left-1/2 -translate-x-1/2 z-[9999]',
        'flex items-center gap-2 rounded-full',
        'border border-white/15 bg-black/78 px-4 py-2 backdrop-blur-xl',
        'text-white text-sm shadow-2xl shadow-black/25',
        'transition-opacity duration-300',
        visible ? 'opacity-100' : 'opacity-0 pointer-events-none',
      )}
    >
      <Presentation className="h-4 w-4 text-white/60 mr-1" />

      <button
        onClick={onPrev}
        disabled={isFirst}
        className="p-1.5 rounded-full hover:bg-white/20 disabled:opacity-30 disabled:cursor-not-allowed transition-colors"
        aria-label="Previous slide"
      >
        <ChevronLeft className="h-4 w-4" />
      </button>

      <span className="min-w-[4rem] text-center font-mono tabular-nums">
        {currentIndex + 1} / {totalSlides}
      </span>

      <button
        onClick={onNext}
        disabled={isLast}
        className="p-1.5 rounded-full hover:bg-white/20 disabled:opacity-30 disabled:cursor-not-allowed transition-colors"
        aria-label="Next slide"
      >
        <ChevronRight className="h-4 w-4" />
      </button>

      <div className="w-px h-4 bg-white/30 mx-1" />

      <button
        onClick={onExit}
        className="p-1.5 rounded-full hover:bg-white/20 transition-colors"
        aria-label="Exit presentation"
      >
        <X className="h-4 w-4" />
      </button>
    </div>
  );
});
