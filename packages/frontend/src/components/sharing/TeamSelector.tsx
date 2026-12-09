/**
 * Team Selector Component
 * Dropdown to select a team and grant canvas access
 */

import { memo, useState, useCallback } from 'react';
import * as DropdownMenu from '@radix-ui/react-dropdown-menu';
import { ChevronDown, Users, Plus } from 'lucide-react';

import { Button } from '@d-sket/design-system';
import { cn } from '@/lib/utils';
import type { Team, CanvasRole } from '@/types/permission';
import { CANVAS_ROLE_LABELS, CANVAS_ROLE_DESCRIPTIONS } from '@/types/permission';

export interface TeamSelectorProps {
  teams: Team[];
  onSelect: (teamId: string, role: CanvasRole) => Promise<void>;
}

const roleOptions: CanvasRole[] = ['editor', 'commenter', 'viewer'];

/**
 * Team selector component
 */
export const TeamSelector = memo(function TeamSelector({
  teams,
  onSelect,
}: TeamSelectorProps) {
  const [selectedTeam, setSelectedTeam] = useState<Team | null>(null);
  const [selectedRole, setSelectedRole] = useState<CanvasRole>('viewer');
  const [isAdding, setIsAdding] = useState(false);

  // Handle adding team access
  const handleAdd = useCallback(async () => {
    if (!selectedTeam) return;

    setIsAdding(true);
    try {
      await onSelect(selectedTeam.id, selectedRole);
      setSelectedTeam(null);
    } finally {
      setIsAdding(false);
    }
  }, [selectedTeam, selectedRole, onSelect]);

  if (teams.length === 0) {
    return null;
  }

  return (
    <div className="rounded-lg border border-[var(--color-border)] p-4">
      <p className="text-sm font-medium text-[var(--color-text-primary)] mb-3">
        Grant team access
      </p>

      <div className="flex gap-2">
        {/* Team selector */}
        <DropdownMenu.Root>
          <DropdownMenu.Trigger asChild>
            <button
              className={cn(
                'flex flex-1 items-center justify-between rounded-lg border border-[var(--color-border)]',
                'bg-[var(--color-surface)] px-3 py-2.5 text-sm transition-colors',
                'hover:bg-[var(--color-hover)]',
                isAdding && 'opacity-50 pointer-events-none'
              )}
              disabled={isAdding}
            >
              <div className="flex items-center gap-2">
                {selectedTeam ? (
                  <>
                    <div
                      className="h-6 w-6 rounded flex items-center justify-center"
                      style={{ backgroundColor: selectedTeam.color }}
                    >
                      <Users className="h-3.5 w-3.5 text-white" />
                    </div>
                    <span className="text-[var(--color-text-primary)]">
                      {selectedTeam.name}
                    </span>
                  </>
                ) : (
                  <>
                    <Users className="h-4 w-4 text-[var(--color-text-tertiary)]" />
                    <span className="text-[var(--color-text-tertiary)]">Select a team</span>
                  </>
                )}
              </div>
              <ChevronDown className="h-4 w-4 text-[var(--color-text-tertiary)]" />
            </button>
          </DropdownMenu.Trigger>

          <DropdownMenu.Portal>
            <DropdownMenu.Content
              className={cn(
                'z-50 min-w-[220px] rounded-lg border border-[var(--color-border)]',
                'bg-[var(--color-surface)] p-1.5 shadow-lg'
              )}
              sideOffset={4}
              align="start"
            >
              {teams.map((team) => (
                <DropdownMenu.Item
                  key={team.id}
                  className={cn(
                    'flex items-center gap-2 rounded-md px-3 py-2 cursor-pointer transition-colors',
                    'hover:bg-[var(--color-hover)] focus:outline-none focus:bg-[var(--color-hover)]',
                    selectedTeam?.id === team.id && 'bg-primary-50 dark:bg-primary-950'
                  )}
                  onSelect={() => setSelectedTeam(team)}
                >
                  <div
                    className="h-6 w-6 rounded flex items-center justify-center"
                    style={{ backgroundColor: team.color }}
                  >
                    <Users className="h-3.5 w-3.5 text-white" />
                  </div>
                  <div className="flex-1">
                    <p className="text-sm font-medium text-[var(--color-text-primary)]">
                      {team.name}
                    </p>
                    <p className="text-xs text-[var(--color-text-tertiary)]">
                      {team.memberCount} members
                    </p>
                  </div>
                </DropdownMenu.Item>
              ))}
            </DropdownMenu.Content>
          </DropdownMenu.Portal>
        </DropdownMenu.Root>

        {/* Role selector */}
        <DropdownMenu.Root>
          <DropdownMenu.Trigger asChild>
            <button
              className={cn(
                'flex items-center gap-1.5 rounded-lg border border-[var(--color-border)]',
                'bg-[var(--color-surface)] px-3 py-2 text-sm transition-colors',
                'hover:bg-[var(--color-hover)]',
                isAdding && 'opacity-50 pointer-events-none'
              )}
              disabled={isAdding}
            >
              {CANVAS_ROLE_LABELS[selectedRole]}
              <ChevronDown className="h-4 w-4 text-[var(--color-text-tertiary)]" />
            </button>
          </DropdownMenu.Trigger>

          <DropdownMenu.Portal>
            <DropdownMenu.Content
              className={cn(
                'z-50 min-w-[180px] rounded-lg border border-[var(--color-border)]',
                'bg-[var(--color-surface)] p-1.5 shadow-lg'
              )}
              sideOffset={4}
              align="end"
            >
              {roleOptions.map((role) => (
                <DropdownMenu.Item
                  key={role}
                  className={cn(
                    'flex flex-col rounded-md px-3 py-2 cursor-pointer transition-colors',
                    'hover:bg-[var(--color-hover)] focus:outline-none focus:bg-[var(--color-hover)]',
                    selectedRole === role && 'bg-primary-50 dark:bg-primary-950'
                  )}
                  onSelect={() => setSelectedRole(role)}
                >
                  <span className="text-sm font-medium text-[var(--color-text-primary)]">
                    {CANVAS_ROLE_LABELS[role]}
                  </span>
                  <span className="text-xs text-[var(--color-text-tertiary)]">
                    {CANVAS_ROLE_DESCRIPTIONS[role]}
                  </span>
                </DropdownMenu.Item>
              ))}
            </DropdownMenu.Content>
          </DropdownMenu.Portal>
        </DropdownMenu.Root>

        {/* Add button */}
        <Button
          variant="primary"
          onClick={handleAdd}
          disabled={!selectedTeam || isAdding}
          isLoading={isAdding}
        >
          <Plus className="h-4 w-4" />
        </Button>
      </div>
    </div>
  );
});

export default TeamSelector;
