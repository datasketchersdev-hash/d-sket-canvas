/**
 * Pending Invitations Panel Component
 * Shows pending invitations for the current user with accept/decline actions
 */

import { memo, useState, useCallback, useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import { Mail, Check, X, Clock, Users, FolderOpen, Layout } from 'lucide-react';

import { Button } from '@d-sket/design-system';
import { Avatar, AvatarImage, AvatarFallback, getInitials } from '@d-sket/design-system';
import { cn } from '@/lib/utils';
import { usePermissionVM } from '@/hooks/mvvm/usePermissionVM';
import type { Invitation } from '@/types/permission';
import { WORKSPACE_ROLE_LABELS, TEAM_ROLE_LABELS, CANVAS_ROLE_LABELS } from '@/types/permission';
import { Spinner } from '@/components/common/Loaders';
import { loggers } from '@/lib/logger';
import { Badge } from '@d-sket/design-system';

export interface PendingInvitationsPanelProps {
  className?: string;
}

/**
 * Get role label based on invitation type
 */
function getRoleLabel(invitation: Invitation): string {
  switch (invitation.type) {
    case 'workspace':
      return WORKSPACE_ROLE_LABELS[invitation.role as keyof typeof WORKSPACE_ROLE_LABELS] || invitation.role;
    case 'team':
      return TEAM_ROLE_LABELS[invitation.role as keyof typeof TEAM_ROLE_LABELS] || invitation.role;
    case 'canvas':
      return CANVAS_ROLE_LABELS[invitation.role as keyof typeof CANVAS_ROLE_LABELS] || invitation.role;
    default:
      return invitation.role;
  }
}

/**
 * Get invitation target name and icon
 */
function getInvitationTarget(
  invitation: Invitation,
  t: (key: string) => string
): { name: string; icon: React.ReactNode } {
  switch (invitation.type) {
    case 'workspace':
      return {
        name: invitation.workspace?.name || t('invitation.unknown.workspace'),
        icon: <FolderOpen className="h-4 w-4" />,
      };
    case 'team':
      return {
        name: invitation.team?.name || t('invitation.unknown.team'),
        icon: <Users className="h-4 w-4" />,
      };
    case 'canvas':
      return {
        name: invitation.canvas?.name || t('invitation.unknown.canvas'),
        icon: <Layout className="h-4 w-4" />,
      };
    default:
      return { name: t('invitation.unknown.item'), icon: <Mail className="h-4 w-4" /> };
  }
}

/**
 * Format date for display
 */
function formatExpirationDate(
  dateString: string,
  t: (key: string, opts?: Record<string, unknown>) => string
): string {
  const date = new Date(dateString);
  const now = new Date();
  const diffMs = date.getTime() - now.getTime();
  const diffDays = Math.ceil(diffMs / (1000 * 60 * 60 * 24));

  if (diffDays <= 0) return t('pendingInvitations.expiration.expired');
  if (diffDays === 1) return t('pendingInvitations.expiration.tomorrow');
  if (diffDays <= 7) return t('pendingInvitations.expiration.inDays', { count: diffDays });
  return t('pendingInvitations.expiration.onDate', { date: date.toLocaleDateString() });
}

/**
 * Single invitation card
 */
interface InvitationCardProps {
  invitation: Invitation;
  onAccept: (token: string) => Promise<void>;
  onDecline: (token: string) => Promise<void>;
}

const InvitationCard = memo(function InvitationCard({
  invitation,
  onAccept,
  onDecline,
}: InvitationCardProps) {
  const { t } = useTranslation('common');
  const [isAccepting, setIsAccepting] = useState(false);
  const [isDeclining, setIsDeclining] = useState(false);

  const handleAccept = useCallback(async () => {
    setIsAccepting(true);
    try {
      await onAccept(invitation.token);
    } finally {
      setIsAccepting(false);
    }
  }, [invitation.token, onAccept]);

  const handleDecline = useCallback(async () => {
    setIsDeclining(true);
    try {
      await onDecline(invitation.token);
    } finally {
      setIsDeclining(false);
    }
  }, [invitation.token, onDecline]);

  const { name, icon } = getInvitationTarget(invitation, t);
  const roleLabel = getRoleLabel(invitation);
  const isProcessing = isAccepting || isDeclining;

  return (
    <div className="rounded-2xl border border-[var(--glass-border)] bg-[var(--glass-bg-panel)] backdrop-blur-xl shadow-xl p-4">
      {/* Header */}
      <div className="flex items-start gap-3 mb-3">
        <Avatar size="md">
          {invitation.invitedBy.avatar && (
            <AvatarImage src={invitation.invitedBy.avatar} alt={invitation.invitedBy.name} />
          )}
          <AvatarFallback>{getInitials(invitation.invitedBy.name)}</AvatarFallback>
        </Avatar>

        <div className="flex-1 min-w-0">
          <p className="text-sm text-[var(--color-text-primary)]">
            {t('pendingInvitations.invitedToJoin', {
              name: invitation.invitedBy.name,
              target: name,
            })}
          </p>
          <p className="text-xs text-[var(--color-text-tertiary)] mt-0.5">
            {t('invitation.asRole', { role: roleLabel })}
          </p>
        </div>
      </div>

      {/* Target info */}
      <div className="flex items-center gap-2 mb-3 rounded-md bg-[var(--color-background)] px-3 py-2">
        <div className="flex items-center justify-center w-8 h-8 rounded-lg bg-primary-100 dark:bg-primary-900 text-primary-500">
          {icon}
        </div>
        <div className="flex-1 min-w-0">
          <p className="text-sm font-medium text-[var(--color-text-primary)] truncate">
            {name}
          </p>
          <p className="text-xs text-[var(--color-text-tertiary)] capitalize">
            {invitation.type}
          </p>
        </div>
      </div>

      {/* Expiration */}
      <div className="flex items-center gap-1.5 text-xs text-[var(--color-text-tertiary)] mb-4">
        <Clock className="h-3.5 w-3.5" />
        <span>{formatExpirationDate(invitation.expiresAt, t)}</span>
      </div>

      {/* Actions */}
      <div className="flex gap-2">
        <Button
          variant="primary"
          size="sm"
          className="flex-1"
          onClick={handleAccept}
          disabled={isProcessing}
          isLoading={isAccepting}
        >
          <Check className="h-4 w-4" />
          {t('invitation.accept')}
        </Button>
        <Button
          variant="outline"
          size="sm"
          className="flex-1"
          onClick={handleDecline}
          disabled={isProcessing}
          isLoading={isDeclining}
        >
          <X className="h-4 w-4" />
          {t('invitation.decline')}
        </Button>
      </div>
    </div>
  );
});

/**
 * Pending invitations panel component
 */
export const PendingInvitationsPanel = memo(function PendingInvitationsPanel({
  className,
}: PendingInvitationsPanelProps) {
  const { t } = useTranslation('common');
  const {
    pendingInvitations: invitations,
    fetchPendingInvitations,
    acceptInvitation,
    declineInvitation,
    invitationsLoading,
  } = usePermissionVM();
  const [fetchError, setFetchError] = useState<string | null>(null);

  // Fetch invitations on mount
  useEffect(() => {
    let isMounted = true;

    const loadInvitations = async () => {
      try {
        setFetchError(null);
        await fetchPendingInvitations();
      } catch (error) {
        if (isMounted) {
          loggers.api.error('Failed to fetch pending invitations:', error);
          setFetchError(t('pendingInvitations.fetchError'));
        }
      }
    };

    loadInvitations();

    return () => {
      isMounted = false;
    };
  }, [fetchPendingInvitations, t]);

  // Handle accept
  const handleAccept = useCallback(
    async (token: string) => {
      await acceptInvitation(token);
    },
    [acceptInvitation]
  );

  // Handle decline
  const handleDecline = useCallback(
    async (token: string) => {
      await declineInvitation(token);
    },
    [declineInvitation]
  );

  if (invitationsLoading) {
    return (
      <div className={cn('p-6', className)}>
        <div className="flex items-center justify-center py-8">
          <Spinner size="lg" />
        </div>
      </div>
    );
  }

  if (fetchError) {
    return (
      <div className={cn('p-6', className)}>
        <p className="text-sm text-error-500 text-center">{fetchError}</p>
      </div>
    );
  }

  if (invitations.length === 0) {
    return null;
  }

  return (
    <div className={cn('space-y-4', className)}>
      <div className="flex items-center gap-2">
        <Mail className="h-5 w-5 text-primary-500" />
        <h2 className="text-lg font-semibold text-[var(--color-text-primary)]">
          {t('pendingInvitations.title')}
        </h2>
        <Badge>{invitations.length}</Badge>
      </div>

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {invitations.map((invitation) => (
          <InvitationCard
            key={invitation.id}
            invitation={invitation}
            onAccept={handleAccept}
            onDecline={handleDecline}
          />
        ))}
      </div>
    </div>
  );
});

export default PendingInvitationsPanel;
