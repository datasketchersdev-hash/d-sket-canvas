/**
 * PresenceAvatarList Component — Phase 3-A
 * 현재 캔버스에 접속한 팀원 아바타 목록
 * 최대 MAX_VISIBLE개 표시 + "+N명" 오버플로우 배지
 */

import { memo, useMemo } from 'react';
import * as Tooltip from '@radix-ui/react-tooltip';

import { useCollaborationPresenceVM } from '@/hooks/mvvm/useCollaborationPresenceVM';
import { cn } from '@/lib/utils';

const MAX_VISIBLE = 3;

function getInitials(name: string): string {
  return name
    .split(/\s+/)
    .slice(0, 2)
    .map((w) => w[0]?.toUpperCase() ?? '')
    .join('');
}

interface AvatarBubbleProps {
  name: string;
  color: string;
  avatarUrl?: string;
  size?: number;
}

const AvatarBubble = memo(function AvatarBubble({ name, color, avatarUrl, size = 32 }: AvatarBubbleProps) {
  const style = useMemo(
    () => ({ backgroundColor: color, width: size, height: size, minWidth: size }),
    [color, size]
  );

  return (
    <div
      className="flex items-center justify-center rounded-full text-[11px] font-bold text-white shadow-md ring-2 ring-[var(--color-surface)]"
      style={style}
      title={name}
    >
      {avatarUrl ? (
        <img
          src={avatarUrl}
          alt={name}
          loading="lazy"
          className="h-full w-full rounded-full object-cover"
          onError={(e) => { (e.currentTarget as HTMLImageElement).style.display = 'none'; }}
        />
      ) : (
        getInitials(name) || '?'
      )}
    </div>
  );
});

export interface PresenceAvatarListProps {
  className?: string;
}

/**
 * Phase 3-A: 우상단 Presence 아바타 목록
 * - 본인 제외 최대 3명 표시
 * - 초과 시 "+N명" 배지
 * - 각 아바타 호버 → 이름 툴팁
 */
export const PresenceAvatarList = memo(function PresenceAvatarList({ className }: PresenceAvatarListProps) {
  const { otherParticipants: remoteParticipants } = useCollaborationPresenceVM();

  if (remoteParticipants.length === 0) return null;

  const visible = remoteParticipants.slice(0, MAX_VISIBLE);
  const overflow = remoteParticipants.length - MAX_VISIBLE;

  return (
    <Tooltip.Provider delayDuration={300}>
      <div className={cn('flex items-center gap-0 -space-x-2', className)}>
        {visible.map((p) => (
          <Tooltip.Root key={p.id}>
            <Tooltip.Trigger asChild>
              <div className="cursor-default transition-transform hover:z-10 hover:scale-110 hover:-translate-y-0.5">
                <AvatarBubble
                  name={p.name}
                  color={p.color}
                  avatarUrl={p.avatarUrl}
                />
              </div>
            </Tooltip.Trigger>
            <Tooltip.Portal>
              <Tooltip.Content
                className="z-50 rounded-lg border border-[var(--color-border)] bg-[var(--color-surface)] px-2.5 py-1.5 text-xs shadow-lg"
                sideOffset={6}
              >
                <span className="font-medium text-[var(--color-text-primary)]">{p.name}</span>
                {p.status && (
                  <span className="ml-1.5 capitalize text-[var(--color-text-tertiary)]">
                    · {p.status}
                  </span>
                )}
                <Tooltip.Arrow className="fill-[var(--color-surface)]" />
              </Tooltip.Content>
            </Tooltip.Portal>
          </Tooltip.Root>
        ))}

        {/* "+N명" 오버플로우 배지 */}
        {overflow > 0 && (
          <Tooltip.Root>
            <Tooltip.Trigger asChild>
              <div
                className="flex h-8 w-8 cursor-default items-center justify-center rounded-full bg-[var(--color-hover)] text-[11px] font-semibold text-[var(--color-text-secondary)] ring-2 ring-[var(--color-surface)] transition-transform hover:scale-110"
              >
                +{overflow}
              </div>
            </Tooltip.Trigger>
            <Tooltip.Portal>
              <Tooltip.Content
                className="z-50 max-w-[180px] rounded-lg border border-[var(--color-border)] bg-[var(--color-surface)] px-2.5 py-1.5 text-xs shadow-lg"
                sideOffset={6}
              >
                <div className="flex flex-col gap-0.5">
                  {remoteParticipants.slice(MAX_VISIBLE).map((p) => (
                    <span key={p.id} className="text-[var(--color-text-primary)]">{p.name}</span>
                  ))}
                </div>
                <Tooltip.Arrow className="fill-[var(--color-surface)]" />
              </Tooltip.Content>
            </Tooltip.Portal>
          </Tooltip.Root>
        )}
      </div>
    </Tooltip.Provider>
  );
});

export default PresenceAvatarList;
