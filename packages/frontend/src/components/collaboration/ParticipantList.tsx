/**
 * Participant List Component
 * Shows active collaborators on the canvas
 */

import { memo, useState, useMemo } from 'react';
import * as Popover from '@radix-ui/react-popover';
import { Users, X } from 'lucide-react';
import { useTranslation } from 'react-i18next';

import { useCollaborationPresenceVM } from '@/hooks/mvvm/useCollaborationPresenceVM';
import { ParticipantAvatar } from './ParticipantAvatar';
import { Button } from '@d-sket/design-system';
import { cn } from '@/lib/utils';
import type { Participant } from '@/types/collaboration';

export interface ParticipantListProps {
  compact?: boolean;
  maxVisible?: number;
  onParticipantClick?: (participant: Participant) => void;
}

/**
 * Show active collaborators with overflow indicator
 */
export const ParticipantList = memo(function ParticipantList({
  compact = false,
  maxVisible = 5,
  onParticipantClick,
}: ParticipantListProps) {
  const { t } = useTranslation('canvas');
  const { otherParticipants: unsortedOthers } = useCollaborationPresenceVM();
  const [isOpen, setIsOpen] = useState(false);

  // 정렬은 컴포넌트 책임 (참가 순서 — UI 표시 정책)
  const otherParticipants = useMemo(
    () => [...unsortedOthers].sort(
      (a, b) => new Date(a.joinedAt).getTime() - new Date(b.joinedAt).getTime(),
    ),
    [unsortedOthers],
  );

  const visibleParticipants = otherParticipants.slice(0, maxVisible);
  const hiddenCount = Math.max(0, otherParticipants.length - maxVisible);

  if (otherParticipants.length === 0) {
    return (
      <div className="flex items-center gap-2 text-sm text-[var(--color-text-tertiary)]">
        <Users className="h-4 w-4" />
        <span>{t('collaboration.onlyYou')}</span>
      </div>
    );
  }

  if (compact) {
    return (
      <Popover.Root open={isOpen} onOpenChange={setIsOpen}>
        <Popover.Trigger asChild>
          <Button
            variant="ghost"
            size="sm"
            className="relative gap-2"
            title={t('collaboration.collaboratorsTitle', { count: otherParticipants.length })}
          >
            <Users className="h-4 w-4" />
            <span className="text-xs font-medium">{otherParticipants.length}</span>
          </Button>
        </Popover.Trigger>
        <Popover.Portal>
          <Popover.Content
            className="z-50 w-72 rounded-xl border border-[var(--color-border)] bg-[var(--color-surface)] p-4 shadow-xl"
            sideOffset={8}
            align="end"
          >
            <div className="flex items-center justify-between mb-3">
              <h3 className="text-sm font-semibold text-[var(--color-text-primary)]">
                {t('collaboration.collaboratorsTitle', { count: otherParticipants.length })}
              </h3>
              <Popover.Close asChild>
                <button
                  className="rounded-md p-1 hover:bg-[var(--color-background)] transition-colors"
                  aria-label={t('settings.close')}
                >
                  <X className="h-4 w-4 text-[var(--color-text-tertiary)]" />
                </button>
              </Popover.Close>
            </div>
            <div className="space-y-2 max-h-64 overflow-y-auto">
              {otherParticipants.map((participant) => (
                <div
                  key={participant.id}
                  className={cn(
                    'flex items-center gap-3 rounded-lg p-2 transition-colors',
                    'hover:bg-[var(--color-background)]',
                    onParticipantClick && 'cursor-pointer'
                  )}
                  onClick={() => onParticipantClick?.(participant)}
                >
                  <ParticipantAvatar
                    participant={participant}
                    size="sm"
                    showTooltip={false}
                  />
                  <div className="flex-1 min-w-0">
                    <p className="text-sm font-medium text-[var(--color-text-primary)] truncate">
                      {participant.name}
                    </p>
                    <p className="text-xs text-[var(--color-text-tertiary)] truncate">
                      {participant.email}
                    </p>
                  </div>
                  <span
                    className={cn(
                      'h-2 w-2 rounded-full',
                      participant.isOnline ? 'bg-green-500' : 'bg-gray-300 dark:bg-gray-600'
                    )}
                  />
                </div>
              ))}
            </div>
            <Popover.Arrow className="fill-[var(--color-surface)]" />
          </Popover.Content>
        </Popover.Portal>
      </Popover.Root>
    );
  }

  return (
    <div className="flex items-center">
      {/* Visible avatars */}
      <div className="flex -space-x-2">
        {visibleParticipants.map((participant) => (
          <ParticipantAvatar
            key={participant.id}
            participant={participant}
            size="sm"
            onClick={() => onParticipantClick?.(participant)}
          />
        ))}
      </div>

      {/* Overflow indicator */}
      {hiddenCount > 0 && (
        <Popover.Root open={isOpen} onOpenChange={setIsOpen}>
          <Popover.Trigger asChild>
            <button
              className={cn(
                '-ml-2 flex h-8 w-8 items-center justify-center rounded-full',
                'bg-[var(--color-background)] text-xs font-medium text-[var(--color-text-secondary)]',
                'ring-2 ring-[var(--color-surface)] hover:bg-[var(--color-border)]',
                'transition-colors cursor-pointer'
              )}
            >
              +{hiddenCount}
            </button>
          </Popover.Trigger>
          <Popover.Portal>
            <Popover.Content
              className="z-50 w-64 rounded-xl border border-[var(--color-border)] bg-[var(--color-surface)] p-3 shadow-xl"
              sideOffset={8}
              align="center"
            >
              <p className="text-xs font-medium text-[var(--color-text-secondary)] mb-2">
                {t('collaboration.moreCollaborators', { count: hiddenCount })}
              </p>
              <div className="space-y-2 max-h-48 overflow-y-auto">
                {otherParticipants.slice(maxVisible).map((participant) => (
                  <div
                    key={participant.id}
                    className={cn(
                      'flex items-center gap-2 rounded-lg p-1.5 transition-colors',
                      'hover:bg-[var(--color-background)]',
                      onParticipantClick && 'cursor-pointer'
                    )}
                    onClick={() => onParticipantClick?.(participant)}
                  >
                    <ParticipantAvatar
                      participant={participant}
                      size="xs"
                      showTooltip={false}
                    />
                    <span className="text-sm text-[var(--color-text-primary)] truncate">
                      {participant.name}
                    </span>
                  </div>
                ))}
              </div>
              <Popover.Arrow className="fill-[var(--color-surface)]" />
            </Popover.Content>
          </Popover.Portal>
        </Popover.Root>
      )}
    </div>
  );
});

export default ParticipantList;
