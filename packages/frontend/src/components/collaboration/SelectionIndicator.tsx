/**
 * Selection Indicator Component
 * Shows which users have selected a node
 */

import { memo, useMemo } from 'react';

import { useCollaborationPresenceVM } from '@/hooks/mvvm/useCollaborationPresenceVM';
import { Avatar, AvatarFallback, getInitials } from '@d-sket/design-system';
import { cn } from '@/lib/utils';
import type { Participant } from '@/types/collaboration';

export interface SelectionIndicatorProps {
  nodeId: string;
  className?: string;
}

/**
 * Shows colored border and avatars for nodes selected by other users
 */
export const SelectionIndicator = memo(function SelectionIndicator({
  nodeId,
  className,
}: SelectionIndicatorProps) {
  const { selections, participants, currentUser } = useCollaborationPresenceVM();

  // Find users who have this node selected
  const selectedBy = useMemo(() => {
    const selectors: Participant[] = [];

    selections.forEach((selection, userId) => {
      // Skip current user
      if (userId === currentUser?.id) return;

      // Check if this user has the node selected
      if (selection.nodeIds.includes(nodeId)) {
        const participant = participants.find((p) => p.id === userId);
        if (participant) {
          selectors.push(participant);
        }
      }
    });

    return selectors;
  }, [selections, participants, currentUser?.id, nodeId]);

  // Use the first selector's color for the border, or blend colors
  const primaryColor = selectedBy[0]?.color || '#6366f1';
  const hasMultiple = selectedBy.length > 1;
  const secondColor = selectedBy[1]?.color;

  // useMemo는 early return 전에 호출되어야 React Hooks 규칙 충족.
  const ringStyle = useMemo<React.CSSProperties>(() => ({
    '--tw-ring-color': primaryColor,
    boxShadow: hasMultiple
      ? `0 0 0 2px ${primaryColor}, 0 0 0 4px ${secondColor || primaryColor}`
      : undefined,
  } as React.CSSProperties), [primaryColor, hasMultiple, secondColor]);

  if (selectedBy.length === 0) {
    return null;
  }

  return (
    <div className={cn('pointer-events-none absolute inset-0', className)}>
      {/* Selection border */}
      <div
        className={cn(
          'absolute inset-0 rounded-lg transition-all duration-200',
          hasMultiple ? 'ring-4' : 'ring-2'
        )}
        style={ringStyle}
      />

      {/* User avatars */}
      <div className="absolute -top-3 left-2 flex -space-x-1.5">
        {selectedBy.slice(0, 3).map((participant) => (
          <div
            key={participant.id}
            className="ring-2 ring-[var(--color-surface)] rounded-full"
          >
            <Avatar size="xs">
              <AvatarFallback
                style={{ backgroundColor: participant.color }}
                className="text-[8px] text-white"
              >
                {getInitials(participant.name)}
              </AvatarFallback>
            </Avatar>
          </div>
        ))}
        {selectedBy.length > 3 && (
          <div
            className={cn(
              'flex h-6 w-6 items-center justify-center rounded-full',
              'bg-[var(--color-background)] text-[10px] font-medium text-[var(--color-text-secondary)]',
              'ring-2 ring-[var(--color-surface)]'
            )}
          >
            +{selectedBy.length - 3}
          </div>
        )}
      </div>
    </div>
  );
});

/**
 * Higher-order component to wrap nodes with selection indicator
 */
export interface WithSelectionIndicatorProps {
  nodeId: string;
  children: React.ReactNode;
}

export const WithSelectionIndicator = memo(function WithSelectionIndicator({
  nodeId,
  children,
}: WithSelectionIndicatorProps) {
  return (
    <div className="relative">
      {children}
      <SelectionIndicator nodeId={nodeId} />
    </div>
  );
});

export default SelectionIndicator;
