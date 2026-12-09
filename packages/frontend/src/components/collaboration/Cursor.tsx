/**
 * Cursor Component
 * Displays a remote user's cursor with smooth animation
 */

import { memo, useEffect, useState } from 'react';
import { cn } from '@/lib/utils';

// Module-level constants — created once, reused every render
const LABEL_STYLE: React.CSSProperties = { backgroundColor: 'var(--collab-color)' };
const TYPING_DELAYS: React.CSSProperties[] = [
  { animationDelay: '0ms' },
  { animationDelay: '150ms' },
  { animationDelay: '300ms' },
];

export interface CursorProps {
  userId: string;
  userName: string;
  color: string;
  position: { x: number; y: number };
  isTyping?: boolean;
}

/**
 * Remote user cursor display with smooth animations
 */
export const Cursor = memo(function Cursor({
  userId,
  userName,
  color,
  position,
  isTyping = false,
}: CursorProps) {
  const [isVisible, setIsVisible] = useState(false);

  // Animate in on mount
  useEffect(() => {
    const timer = setTimeout(() => setIsVisible(true), 50);
    return () => clearTimeout(timer);
  }, []);

  return (
    <div
      className={cn(
        'pointer-events-none absolute z-50 transition-all duration-100 ease-out',
        isVisible ? 'opacity-100' : 'opacity-0'
      )}
      style={{
        transform: `translate(${position.x}px, ${position.y}px)`,
        '--collab-color': color,
      } as React.CSSProperties}
      data-user-id={userId}
    >
      {/* Cursor SVG */}
      <svg
        className="h-5 w-5 drop-shadow-sm"
        viewBox="0 0 24 24"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        style={{ transform: 'rotate(-12deg)' }}
      >
        <path
          d="M5.65376 12.4565C5.09277 11.4284 5.65376 10.1734 6.77571 9.93934L17.8303 7.54088C19.1774 7.25545 20.4142 8.49236 20.1287 9.8395L17.7303 20.894C17.4963 22.016 16.2413 22.577 15.2132 22.016L10.2882 19.0735C9.4908 18.6341 9.13421 17.6831 9.48085 16.8451L11.2913 12.4565"
          fill="var(--collab-color)"
          stroke="white"
          strokeWidth="1.5"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>

      {/* User name label */}
      <div
        className={cn(
          'absolute left-4 top-4 flex items-center gap-1.5 rounded-full px-2 py-0.5 text-xs font-medium text-white shadow-md transition-all duration-200',
          isTyping && 'pr-3'
        )}
        style={LABEL_STYLE}
      >
        <span className="max-w-[100px] truncate">{userName}</span>

        {/* Typing indicator */}
        {isTyping && (
          <div className="flex items-center gap-0.5">
            {TYPING_DELAYS.map((s, i) => (
              <span
                key={i}
                className="h-1 w-1 animate-bounce rounded-full bg-white"
                style={s}
              />
            ))}
          </div>
        )}
      </div>
    </div>
  );
});

export default Cursor;
