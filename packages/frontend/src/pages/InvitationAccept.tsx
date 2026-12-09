/**
 * Invitation Accept Page
 * Landing page for invitation links with accept/decline functionality
 */

import { useEffect } from 'react';
import { useParams, useNavigate, Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import {
  Check,
  X,
  Mail,
  Users,
  FolderOpen,
  Layout,
  Loader2,
  AlertCircle,
  Clock,
  AlertTriangle,
} from 'lucide-react';

import { Button } from '@d-sket/design-system';
import { Avatar, AvatarImage, AvatarFallback, getInitials } from '@d-sket/design-system';
import { cn } from '@/lib/utils';
import { useAuthStore, useIsAuthenticated } from '@/store/authStore';
import type { Invitation } from '@/types/permission';
import { WORKSPACE_ROLE_LABELS, TEAM_ROLE_LABELS, CANVAS_ROLE_LABELS } from '@/types/permission';
import { Badge } from '@d-sket/design-system';
import { useInvitation } from '@/hooks/useInvitation';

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
 * Get invitation type info
 */
function getInvitationInfo(
  invitation: Invitation,
  t: (key: string, opts?: Record<string, unknown>) => string
): {
  name: string;
  icon: React.ReactNode;
  typeLabel: string;
} {
  switch (invitation.type) {
    case 'workspace':
      return {
        name: invitation.workspace?.name || t('invitation.unknown.workspace'),
        icon: <FolderOpen className="h-8 w-8" />,
        typeLabel: t('invitation.type.workspace'),
      };
    case 'team':
      return {
        name: invitation.team?.name || t('invitation.unknown.team'),
        icon: <Users className="h-8 w-8" />,
        typeLabel: t('invitation.type.team'),
      };
    case 'canvas':
      return {
        name: invitation.canvas?.name || t('invitation.unknown.canvas'),
        icon: <Layout className="h-8 w-8" />,
        typeLabel: t('invitation.type.canvas'),
      };
    default:
      return {
        name: t('invitation.unknown.item'),
        icon: <Mail className="h-8 w-8" />,
        typeLabel: t('invitation.type.item'),
      };
  }
}

/**
 * Check if invitation is expired
 */
function isExpired(dateString: string): boolean {
  return new Date(dateString) < new Date();
}

/**
 * Format expiration date (relative + local timezone absolute)
 */
function formatExpiration(dateString: string, t: (key: string, opts?: Record<string, unknown>) => string): string {
  const date = new Date(dateString);
  const now = new Date();
  const diffMs = date.getTime() - now.getTime();
  const diffHours = Math.floor(diffMs / (1000 * 60 * 60));
  const diffDays = Math.floor(diffMs / (1000 * 60 * 60 * 24));

  if (diffMs < 0) return t('invitation.expiration.expired');
  if (diffHours < 1) return t('invitation.expiration.lessThanHour');
  if (diffHours < 24) return t('invitation.expiration.hours', { count: diffHours });
  if (diffDays === 1) return t('invitation.expiration.oneDay');
  return t('invitation.expiration.days', { count: diffDays });
}

/**
 * Format expiration as local datetime string for tooltip/title
 */
function formatExpirationLocalTime(dateString: string): string {
  const date = new Date(dateString);
  return date.toLocaleString(undefined, {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    timeZoneName: 'short',
  });
}

/**
 * Invitation accept page component
 */
export default function InvitationAcceptPage() {
  const { t } = useTranslation('common');
  const { token } = useParams<{ token: string }>();
  const navigate = useNavigate();
  const isAuthenticated = useIsAuthenticated();
  const { user } = useAuthStore();

  // #544: API 로직을 useInvitation 훅으로 추출
  const {
    invitation,
    isLoading,
    error,
    isAccepting,
    isDeclining,
    actionResult,
    handleAccept,
    handleDecline,
  } = useInvitation(token);

  // #664: Set document title for accessibility
  useEffect(() => {
    document.title = `${t('invitation.title', 'Invitation')} — D-Sket Canvas`;
  }, [t]);

  // Loading state
  if (isLoading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[var(--color-background)]">
        <div className="flex flex-col items-center gap-4">
          <Loader2 className="h-10 w-10 animate-spin text-primary-500" />
          <p className="text-sm text-[var(--color-text-secondary)]">{t('invitation.loading')}</p>
        </div>
      </div>
    );
  }

  // Error state
  if (error && !invitation) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[var(--color-background)] p-4">
        <div className="max-w-md w-full text-center">
          <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-full bg-error-100 dark:bg-error-900">
            <AlertCircle className="h-8 w-8 text-error-500" />
          </div>
          <h1 className="mt-6 text-2xl font-bold text-[var(--color-text-primary)]">
            {t('invitation.invalid')}
          </h1>
          <p className="mt-2 text-sm text-[var(--color-text-secondary)]">{error}</p>
          <Button variant="primary" className="mt-6" onClick={() => navigate('/?from=invite')}>
            {t('invitation.goHome')}
          </Button>
        </div>
      </div>
    );
  }

  if (!invitation) {
    return null;
  }

  const { name, icon, typeLabel } = getInvitationInfo(invitation, t);
  const roleLabel = getRoleLabel(invitation);
  const expired = isExpired(invitation.expiresAt);

  // #885: 초대 이메일과 현재 로그인 계정 이메일 불일치 감지
  const emailMismatch =
    isAuthenticated &&
    invitation.email &&
    user?.email &&
    invitation.email.toLowerCase() !== user.email.toLowerCase();

  // Success / already-accepted state
  if (actionResult) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[var(--color-background)] p-4">
        <div className="max-w-md w-full text-center">
          <div
            className={cn(
              'mx-auto flex h-16 w-16 items-center justify-center rounded-full',
              actionResult === 'accepted'
                ? 'bg-success-100 dark:bg-success-900'
                : actionResult === 'already-accepted'
                  ? 'bg-primary-100 dark:bg-primary-900'
                  : 'bg-gray-100 dark:bg-gray-900'
            )}
          >
            {actionResult === 'accepted' ? (
              <Check className="h-8 w-8 text-success-500" />
            ) : actionResult === 'already-accepted' ? (
              <Check className="h-8 w-8 text-primary-500" />
            ) : (
              <X className="h-8 w-8 text-[var(--color-text-tertiary)]" />
            )}
          </div>
          <h1 className="mt-6 text-2xl font-bold text-[var(--color-text-primary)]">
            {actionResult === 'accepted'
              ? t('invitation.accepted')
              : actionResult === 'already-accepted'
                ? t('invitation.alreadyAccepted', 'Already a member')
                : t('invitation.declined')}
          </h1>
          <p className="mt-2 text-sm text-[var(--color-text-secondary)]">
            {actionResult === 'accepted'
              ? t('invitation.acceptedDesc', { role: roleLabel, name })
              : actionResult === 'already-accepted'
                ? t('invitation.alreadyAcceptedDesc', { name, defaultValue: 'You already have access to this.' })
                : t('invitation.declinedDesc')}
          </p>
          {actionResult === 'already-accepted' && (
            <Button
              className="mt-6 px-5"
              onClick={() => navigate('/?from=invite')}
            >
              {t('invitation.goHome')}
            </Button>
          )}
        </div>
      </div>
    );
  }

  // Expired state
  if (expired) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[var(--color-background)] p-4">
        <div className="max-w-md w-full text-center">
          <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-full bg-yellow-100 dark:bg-yellow-900">
            <Clock className="h-8 w-8 text-yellow-500" />
          </div>
          <h1 className="mt-6 text-2xl font-bold text-[var(--color-text-primary)]">
            {t('invitation.expired')}
          </h1>
          <p className="mt-2 text-sm text-[var(--color-text-secondary)]">
            {/* #411: invitedBy null/undefined 방어 — fallback: unknownInviter */}
            <span
              className="inline-block max-w-[280px] truncate align-bottom"
              title={invitation.invitedBy?.name ?? t('invitation.unknownInviter', 'Unknown')}
            >
              {t('invitation.expiredDesc', {
                name: invitation.invitedBy?.name ?? t('invitation.unknownInviter', 'Unknown'),
              })}
            </span>
          </p>
          <Button variant="primary" className="mt-6" onClick={() => navigate('/?from=invite')}>
            {t('invitation.goHome')}
          </Button>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen flex items-center justify-center bg-[var(--color-background)] p-4">
      <div className="max-w-md w-full">
        {/* Card */}
        <div className="rounded-2xl border border-[var(--color-border)] bg-[var(--color-surface)] p-8 shadow-xl">
          {/* Icon */}
          <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-xl bg-primary-100 text-primary-500 dark:bg-primary-900">
            {icon}
          </div>

          {/* Title */}
          <h1 className="mt-6 text-center text-2xl font-bold text-[var(--color-text-primary)]">
            {t('invitation.youreInvited')}
          </h1>

          {/* Description */}
          {/* #411: invitedBy null/undefined 방어 */}
          <p className="mt-2 text-center text-sm text-[var(--color-text-secondary)]">
            <span
              className="inline-block max-w-[240px] truncate align-bottom"
              title={invitation.invitedBy?.name ?? t('invitation.unknownInviter', 'Unknown')}
            >
              {t('invitation.invitedToJoin', {
                name: invitation.invitedBy?.name ?? t('invitation.unknownInviter', 'Unknown'),
              })}
            </span>
          </p>

          {/* Target info */}
          <div className="mt-6 rounded-xl bg-[var(--color-background)] p-4">
            <p className="truncate text-lg font-semibold text-[var(--color-text-primary)] text-center" title={name}>
              {name}
            </p>
            <p className="mt-1 text-sm text-[var(--color-text-tertiary)] text-center capitalize">
              {typeLabel}
            </p>
          </div>

          {/* Role badge */}
          <div className="mt-4 flex justify-center">
            <Badge size="lg">
              <Users className="h-4 w-4" />
              {t('invitation.asRole', { role: roleLabel })}
            </Badge>
          </div>

          {/* Inviter info */}
          {/* #411: invitedBy null/undefined 방어 — 기본 아바타 및 "Unknown" fallback */}
          <div className="mt-6 flex items-center justify-center gap-3">
            <Avatar size="sm">
              {invitation.invitedBy?.avatar && (
                <AvatarImage
                  src={invitation.invitedBy.avatar}
                  alt={invitation.invitedBy.name ?? t('invitation.unknownInviter', 'Unknown')}
                />
              )}
              <AvatarFallback>
                {invitation.invitedBy?.name
                  ? getInitials(invitation.invitedBy.name)
                  : '?'}
              </AvatarFallback>
            </Avatar>
            <div className="min-w-0 text-sm">
              <p className="text-[var(--color-text-primary)]">{t('invitation.invitedBy')}</p>
              <p
                className="max-w-[180px] truncate text-[var(--color-text-secondary)]"
                title={invitation.invitedBy?.name ?? t('invitation.unknownInviter', 'Unknown')}
              >
                {invitation.invitedBy?.name ?? t('invitation.unknownInviter', 'Unknown')}
              </p>
            </div>
          </div>

          {/* Expiration — shows relative time with local timezone in title tooltip */}
          <p
            className="mt-4 text-center text-xs text-[var(--color-text-tertiary)]"
            title={formatExpirationLocalTime(invitation.expiresAt)}
          >
            {t('invitation.expiresIn', { time: formatExpiration(invitation.expiresAt, t) })}
          </p>

          {/* #885: 계정 불일치 경고 배너 */}
          {emailMismatch && (
            <div className="mt-4 flex items-start gap-2 rounded-lg border border-warning-200 bg-warning-50 dark:border-warning-800 dark:bg-warning-900/20 p-3">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-warning-500" aria-hidden="true" />
              <p className="text-xs text-warning-700 dark:text-warning-400">
                {t('invitation.emailMismatch', {
                  inviteEmail: invitation.email,
                  currentEmail: user?.email,
                  defaultValue: `이 초대는 ${invitation.email}로 전송되었습니다. 현재 ${user?.email}로 로그인되어 있습니다.`,
                })}
              </p>
            </div>
          )}

          {/* Error */}
          {error && (
            <p className="mt-4 text-center text-sm text-error-500">{error}</p>
          )}

          {/* Actions */}
          <div className="mt-6 flex gap-3">
            {isAuthenticated ? (
              <>
                <Button
                  variant="outline"
                  className="flex-1"
                  onClick={handleDecline}
                  disabled={isAccepting || isDeclining}
                  isLoading={isDeclining}
                >
                  <X className="h-4 w-4" />
                  {t('invitation.decline')}
                </Button>
                <Button
                  variant="primary"
                  className="flex-1"
                  onClick={handleAccept}
                  disabled={isAccepting || isDeclining}
                  isLoading={isAccepting}
                >
                  <Check className="h-4 w-4" />
                  {t('invitation.accept')}
                </Button>
              </>
            ) : (
              <div className="w-full space-y-3">
                <Button variant="primary" className="w-full" onClick={handleAccept}>
                  {t('invitation.signInToAccept')}
                </Button>
                <p className="text-center text-xs text-[var(--color-text-tertiary)]">
                  {t('invitation.noAccount')}{' '}
                  <Link
                    to={`/auth/register?redirect=/invite/${token}`}
                    className="text-primary-500 hover:underline"
                  >
                    {t('invitation.signUp')}
                  </Link>
                </p>
              </div>
            )}
          </div>
        </div>

        {/* Home link */}
        <p className="mt-6 text-center text-sm text-[var(--color-text-tertiary)]">
          <Link to="/" className="hover:text-primary-500 transition-colors">
            {t('invitation.goToCanvas')}
          </Link>
        </p>
      </div>
    </div>
  );
}
