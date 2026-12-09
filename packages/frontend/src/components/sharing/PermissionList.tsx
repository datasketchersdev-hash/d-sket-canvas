/**
 * Permission List Component
 * Displays a list of users/teams with their access permissions
 */

import { memo, useState, useCallback } from 'react';
import * as DropdownMenu from '@radix-ui/react-dropdown-menu';
import { Trash2, ChevronDown, Crown, Users } from 'lucide-react';

import { Button } from '@d-sket/design-system';
import { Avatar, AvatarImage, AvatarFallback, getInitials } from '@d-sket/design-system';
import { cn } from '@/lib/utils';
import type { CanvasPermission, CanvasRole } from '@/types/permission';
import { CANVAS_ROLE_LABELS, CANVAS_ROLE_DESCRIPTIONS } from '@/types/permission';
import { Spinner } from '@/components/common/Loaders';
import { Badge } from '@d-sket/design-system';

export interface PermissionListProps {
  permissions: CanvasPermission[];
  onRoleChange?: (permissionId: string, role: CanvasRole) => Promise<void>;
  onRemove?: (permissionId: string) => Promise<void>;
  isLoading?: boolean;
  emptyMessage?: string;
}

const roleOptions: CanvasRole[] = ['editor', 'commenter', 'viewer'];

/**
 * Single permission entry
 */
interface PermissionEntryProps {
  permission: CanvasPermission;
  onRoleChange?: (permissionId: string, role: CanvasRole) => Promise<void>;
  onRemove?: (permissionId: string) => Promise<void>;
}

const PermissionEntry = memo(function PermissionEntry({
  permission,
  onRoleChange,
  onRemove,
}: PermissionEntryProps) {
  const [isChangingRole, setIsChangingRole] = useState(false);
  const [isRemoving, setIsRemoving] = useState(false);

  const isOwner = permission.role === 'owner';
  const isTeam = permission.type === 'team';

  const handleRoleChange = useCallback(
    async (role: CanvasRole) => {
      if (!onRoleChange) return;
      setIsChangingRole(true);
      try {
        await onRoleChange(permission.id, role);
      } finally {
        setIsChangingRole(false);
      }
    },
    [permission.id, onRoleChange]
  );

  const handleRemove = useCallback(async () => {
    if (!onRemove) return;
    setIsRemoving(true);
    try {
      await onRemove(permission.id);
    } finally {
      setIsRemoving(false);
    }
  }, [permission.id, onRemove]);

  // Get display info
  const displayName = isTeam ? permission.team?.name : permission.user?.name;
  const displayEmail = isTeam ? `${permission.team?.memberCount} members` : permission.user?.email;
  const avatarUrl = isTeam ? undefined : permission.user?.avatar;
  const teamColor = isTeam ? permission.team?.color : undefined;

  return (
    <div className="flex items-center justify-between rounded-lg border border-[var(--color-border)] p-3 hover:bg-[var(--color-hover)] transition-colors">
      <div className="flex items-center gap-3">
        {isTeam ? (
          <div
            className="flex h-10 w-10 items-center justify-center rounded-lg"
            style={{ backgroundColor: teamColor || 'var(--color-primary-100)' }}
          >
            <Users className="h-5 w-5 text-white" />
          </div>
        ) : (
          <Avatar size="md">
            {avatarUrl && <AvatarImage src={avatarUrl} alt={displayName || ''} />}
            <AvatarFallback>{getInitials(displayName || '?')}</AvatarFallback>
          </Avatar>
        )}

        <div>
          <div className="flex items-center gap-2">
            <span className="text-sm font-medium text-[var(--color-text-primary)]">
              {displayName}
            </span>
            {isOwner && (
              <Badge variant="warning">
                <Crown className="h-3 w-3" />
                Owner
              </Badge>
            )}
          </div>
          <span className="text-xs text-[var(--color-text-tertiary)]">{displayEmail}</span>
        </div>
      </div>

      <div className="flex items-center gap-2">
        {/* Role selector */}
        {!isOwner && onRoleChange ? (
          <DropdownMenu.Root>
            <DropdownMenu.Trigger asChild>
              <button
                className={cn(
                  'flex items-center gap-1 rounded-md px-2.5 py-1.5 text-sm transition-colors',
                  'text-[var(--color-text-secondary)] hover:bg-[var(--color-background)]',
                  isChangingRole && 'opacity-50 pointer-events-none'
                )}
                disabled={isChangingRole}
              >
                {CANVAS_ROLE_LABELS[permission.role]}
                <ChevronDown className="h-3.5 w-3.5" />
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
                      permission.role === role && 'bg-primary-50 dark:bg-primary-950'
                    )}
                    onSelect={() => handleRoleChange(role)}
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
        ) : (
          <span className="text-sm text-[var(--color-text-secondary)]">
            {CANVAS_ROLE_LABELS[permission.role]}
          </span>
        )}

        {/* Remove button */}
        {!isOwner && onRemove && (
          <Button
            variant="ghost"
            size="icon-sm"
            onClick={handleRemove}
            disabled={isRemoving}
            className="text-error-500 hover:bg-error-50 dark:hover:bg-error-950"
            title="Remove access"
          >
            {isRemoving ? (
              <Spinner size="xs" variant="error" />
            ) : (
              <Trash2 className="h-4 w-4" />
            )}
          </Button>
        )}
      </div>
    </div>
  );
});

/**
 * Permission list component
 */
export const PermissionList = memo(function PermissionList({
  permissions,
  onRoleChange,
  onRemove,
  isLoading,
  emptyMessage = 'No permissions found',
}: PermissionListProps) {
  if (isLoading) {
    return (
      <div className="flex items-center justify-center py-8">
        <Spinner size="lg" />
      </div>
    );
  }

  if (permissions.length === 0) {
    return (
      <div className="text-center py-8">
        <Users className="mx-auto h-12 w-12 text-[var(--color-text-tertiary)]" />
        <p className="mt-4 text-sm text-[var(--color-text-secondary)]">{emptyMessage}</p>
      </div>
    );
  }

  // Sort permissions: owner first, then by type (user, team), then by name
  const sortedPermissions = [...permissions].sort((a, b) => {
    // Owner first
    if (a.role === 'owner' && b.role !== 'owner') return -1;
    if (b.role === 'owner' && a.role !== 'owner') return 1;

    // Then by type
    if (a.type !== b.type) return a.type === 'user' ? -1 : 1;

    // Then by name
    const nameA = a.type === 'team' ? a.team?.name : a.user?.name;
    const nameB = b.type === 'team' ? b.team?.name : b.user?.name;
    return (nameA || '').localeCompare(nameB || '');
  });

  return (
    <div className="space-y-2">
      {sortedPermissions.map((permission) => (
        <PermissionEntry
          key={permission.id}
          permission={permission}
          onRoleChange={onRoleChange}
          onRemove={onRemove}
        />
      ))}
    </div>
  );
});

export default PermissionList;
