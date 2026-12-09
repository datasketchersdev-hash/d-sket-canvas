/**
 * Participant Avatar Component
 * Shows a single participant's avatar with status indicator
 */

import { memo, useMemo } from 'react';
import * as Tooltip from '@radix-ui/react-tooltip';

import { Avatar, AvatarImage, AvatarFallback, getInitials } from '@d-sket/design-system';
import { cn } from '@/lib/utils';
import type { Participant } from '@/types/collaboration';

export interface ParticipantAvatarProps {
  participant: Participant;
  size?: 'xs' | 'sm' | 'md' | 'lg';
  showStatus?: boolean;
  showTooltip?: boolean;
  onClick?: () => void;
}

/**
 * Status indicator colors
 */
const statusColors = {
  active: 'bg-green-500',
  away: 'bg-yellow-500',
  idle: 'bg-gray-400 dark:bg-gray-500',
  offline: 'bg-gray-300 dark:bg-gray-600',
};

/**
 * Status indicator size based on avatar size
 */
const statusSizes = {
  xs: 'h-1.5 w-1.5 -right-0.5 -bottom-0.5',
  sm: 'h-2 w-2 right-0 bottom-0',
  md: 'h-2.5 w-2.5 right-0 bottom-0',
  lg: 'h-3 w-3 right-0.5 bottom-0.5',
};

/**
 * Single participant avatar with online status
 */
export const ParticipantAvatar = memo(function ParticipantAvatar({
  participant,
  size = 'md',
  showStatus = true,
  showTooltip = true,
  onClick,
}: ParticipantAvatarProps) {
  const status = participant.isOnline
    ? participant.status || 'active'
    : 'offline';

  const containerStyle = useMemo(
    () => ({ borderColor: participant.color }),
    [participant.color]
  );
  const ringStyle = useMemo(
    () => ({ '--tw-ring-color': participant.color } as React.CSSProperties),
    [participant.color]
  );
  const fallbackStyle = useMemo(
    () => ({ backgroundColor: participant.color }),
    [participant.color]
  );

  const avatarContent = (
    <div
      className={cn(
        'relative inline-block cursor-pointer transition-transform hover:scale-105',
        onClick && 'cursor-pointer'
      )}
      onClick={onClick}
      style={containerStyle}
    >
      <Avatar
        size={size}
        className="ring-2 ring-offset-2 ring-offset-[var(--color-surface)]"
        style={ringStyle}
      >
        {participant.avatarUrl ? (
          <AvatarImage src={participant.avatarUrl} alt={participant.name} />
        ) : null}
        <AvatarFallback
          style={fallbackStyle}
          className="text-white"
        >
          {getInitials(participant.name)}
        </AvatarFallback>
      </Avatar>

      {/* Status indicator — #1049: aria-label for a11y, pattern for color-blind users */}
      {showStatus && (
        <span
          className={cn(
            'absolute rounded-full ring-2 ring-[var(--color-surface)]',
            statusColors[status],
            statusSizes[size],
            // Hollow ring for offline/idle to distinguish from filled active/away
            (status === 'offline' || status === 'idle') && 'ring-inset border border-current',
          )}
          aria-label={status}
          role="status"
        />
      )}
    </div>
  );

  if (!showTooltip) {
    return avatarContent;
  }

  return (
    <Tooltip.Provider delayDuration={200}>
      <Tooltip.Root>
        <Tooltip.Trigger asChild>{avatarContent}</Tooltip.Trigger>
        <Tooltip.Portal>
          <Tooltip.Content
            className="z-50 rounded-lg border border-[var(--color-border)] bg-[var(--color-surface)] px-3 py-2 text-sm shadow-lg"
            sideOffset={8}
          >
            <div className="flex flex-col gap-0.5">
              <span className="font-medium text-[var(--color-text-primary)]">
                {participant.name}
              </span>
              <span className="text-xs text-[var(--color-text-tertiary)]">
                {participant.email}
              </span>
              <span
                className={cn(
                  'mt-1 text-xs capitalize',
                  status === 'active' && 'text-green-600 dark:text-green-400',
                  status === 'away' && 'text-yellow-600 dark:text-yellow-400',
                  status === 'idle' && 'text-gray-500 dark:text-gray-400',
                  status === 'offline' && 'text-gray-400 dark:text-gray-500'
                )}
              >
                {status}
              </span>
            </div>
            <Tooltip.Arrow className="fill-[var(--color-surface)]" />
          </Tooltip.Content>
        </Tooltip.Portal>
      </Tooltip.Root>
    </Tooltip.Provider>
  );
});

export default ParticipantAvatar;
