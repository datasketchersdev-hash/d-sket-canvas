/**
 * PresenceCursor Component — Phase 3-A
 * 팀원 커서: 이니셜 색상 배지 + 이름 레이블 (100ms 이내 반영)
 * 모바일: 미표시 (CursorOverlay에서 제어)
 */

import { memo, useEffect, useState } from 'react';
import { cn } from '@/lib/utils';

// Module-level constants — created once, reused every render
const BADGE_STYLE: React.CSSProperties = { backgroundColor: 'var(--collab-color)' };
const TYPING_DELAYS: React.CSSProperties[] = [
  { animationDelay: '0ms' },
  { animationDelay: '150ms' },
  { animationDelay: '300ms' },
];

export interface PresenceCursorProps {
  userId: string;
  userName: string;
  color: string;
  position: { x: number; y: number };
  isTyping?: boolean;
}

/** 이름에서 이니셜 추출 (최대 2자) */
function getInitials(name: string): string {
  return name
    .split(/\s+/)
    .slice(0, 2)
    .map((w) => w[0]?.toUpperCase() ?? '')
    .join('');
}

/**
 * Phase 3-A: 팀원 커서 — 이니셜 배지 + 이름 레이블
 * transition-all duration-100 으로 100ms 이내 위치 반영
 */
export const PresenceCursor = memo(function PresenceCursor({
  userId,
  userName,
  color,
  position,
  isTyping = false,
}: PresenceCursorProps) {
  const [isVisible, setIsVisible] = useState(false);

  // mount 시 opacity fade-in
  useEffect(() => {
    const t = setTimeout(() => setIsVisible(true), 30);
    return () => clearTimeout(t);
  }, []);

  const initials = getInitials(userName);

  return (
    <div
      className={cn(
        'pointer-events-none absolute z-50 transition-all duration-100 ease-out',
        isVisible ? 'opacity-100' : 'opacity-0'
      )}
      style={{ transform: `translate(${position.x}px, ${position.y}px)`, '--collab-color': color } as React.CSSProperties}
      data-user-id={userId}
    >
      {/* 이니셜 원형 배지 (커서 포인터) */}
      <div
        className="flex h-7 w-7 items-center justify-center rounded-full text-[10px] font-bold text-white shadow-md ring-2 ring-white"
        style={BADGE_STYLE}
        aria-hidden="true"
      >
        {initials || '?'}
      </div>

      {/* 이름 레이블 */}
      <div
        className={cn(
          'absolute left-7 top-0.5 flex items-center gap-1 whitespace-nowrap',
          'rounded-full px-2 py-0.5 text-xs font-medium text-white shadow-md',
        )}
        style={BADGE_STYLE}
      >
        <span className="max-w-[96px] truncate">{userName}</span>

        {/* 타이핑 인디케이터 */}
        {isTyping && (
          <span className="flex items-center gap-0.5 pl-0.5">
            {TYPING_DELAYS.map((s, i) => (
              <span
                key={i}
                className="h-1 w-1 animate-bounce rounded-full bg-white"
                style={s}
              />
            ))}
          </span>
        )}
      </div>
    </div>
  );
});

export default PresenceCursor;
