/**
 * Share Link Card Component
 * Displays and manages a share link with copy, settings, and delete functionality
 */

import { memo, useState, useCallback } from 'react';
import { useTranslation } from 'react-i18next';
import * as DropdownMenu from '@radix-ui/react-dropdown-menu';
import {
  Copy,
  Check,
  Trash2,
  Eye,
  Edit3,
  MessageSquare,
  Link2,
  Lock,
  Calendar,
  Users,
  MoreVertical,
  Twitter,
  Linkedin,
} from 'lucide-react';

import { Button } from '@d-sket/design-system';
import { Switch } from '@d-sket/design-system';
import { cn } from '@/lib/utils';
import type { ShareLink, CanvasRole } from '@/types/permission';
import { CANVAS_ROLE_LABELS } from '@/types/permission';
import { logger } from '@/lib/logger';
import { Spinner } from '@/components/common/Loaders';
import { shareViaKakao } from '@/lib/kakao';

/** KakaoTalk brand icon — yellow speech bubble */
function KakaoIcon({ className }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
      <path d="M12 3C6.477 3 2 6.477 2 10.8c0 2.7 1.6 5.08 4.02 6.52l-.98 3.63a.3.3 0 0 0 .44.34l4.24-2.81A11.8 11.8 0 0 0 12 18.6c5.523 0 10-3.477 10-7.8S17.523 3 12 3Z" />
    </svg>
  );
}

export interface ShareLinkCardProps {
  link: ShareLink;
  canvasId: string;
  canvasName?: string;
  onUpdate?: (linkId: string, data: { isActive?: boolean; expiresAt?: string; maxUses?: number; password?: string }) => Promise<void>;
  onDelete?: (linkId: string) => Promise<void>;
}

const roleIcons: Record<CanvasRole, React.ReactNode> = {
  owner: <Edit3 className="h-4 w-4" />,
  editor: <Edit3 className="h-4 w-4" />,
  commenter: <MessageSquare className="h-4 w-4" />,
  viewer: <Eye className="h-4 w-4" />,
};

/**
 * Format date for display (locale comes from Intl default = user's browser locale)
 */
function formatDate(dateString?: string): string {
  if (!dateString) return '—';
  const date = new Date(dateString);
  return date.toLocaleDateString(undefined, {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  });
}

/**
 * Check if link is expired
 */
function isExpired(expiresAt?: string): boolean {
  if (!expiresAt) return false;
  return new Date(expiresAt) < new Date();
}

/**
 * Share link card component
 */
export const ShareLinkCard = memo(function ShareLinkCard({
  link,
  canvasName,
  onUpdate,
  onDelete,
}: ShareLinkCardProps) {
  const { t } = useTranslation('canvas');
  const [isCopied, setIsCopied] = useState(false);
  const [isUpdating, setIsUpdating] = useState(false);
  const [isDeleting, setIsDeleting] = useState(false);
  const [isKakaoSharing, setIsKakaoSharing] = useState(false);

  // Generate full share URL
  const shareUrl = `${window.location.origin}/share/${link.token}`;

  // Handle copy to clipboard
  const handleCopy = useCallback(async () => {
    try {
      await navigator.clipboard.writeText(shareUrl);
      setIsCopied(true);
      setTimeout(() => setIsCopied(false), 2000);
    } catch (error) {
      logger.error('Failed to copy:', error);
    }
  }, [shareUrl]);

  // Handle toggle active status
  const handleToggleActive = useCallback(async () => {
    if (!onUpdate) return;
    setIsUpdating(true);
    try {
      await onUpdate(link.id, { isActive: !link.isActive });
    } finally {
      setIsUpdating(false);
    }
  }, [link.id, link.isActive, onUpdate]);

  // Handle delete
  const handleDelete = useCallback(async () => {
    if (!onDelete) return;
    setIsDeleting(true);
    try {
      await onDelete(link.id);
    } finally {
      setIsDeleting(false);
    }
  }, [link.id, onDelete]);

  const expired = isExpired(link.expiresAt);
  const linkDisabled = !link.isActive || expired;

  return (
    <div
      className={cn(
        'rounded-lg border p-4 transition-colors',
        linkDisabled
          ? 'border-[var(--color-border)] bg-[var(--color-background)] opacity-60'
          : 'border-[var(--color-border)] bg-[var(--color-surface)]'
      )}
    >
      {/* Link URL */}
      <div className="flex items-center gap-2 mb-3">
        <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-primary-100 dark:bg-primary-900/30">
          <Link2 className="h-4 w-4 text-primary-500 dark:text-primary-400" />
        </div>
        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-2">
            <code className="truncate text-sm text-[var(--color-text-secondary)]">
              {shareUrl}
            </code>
          </div>
        </div>
        <div className="flex items-center gap-1.5 shrink-0">
          <Button
            variant="outline"
            size="sm"
            onClick={handleCopy}
          >
            {isCopied ? (
              <>
                <Check className="h-4 w-4 text-success-500" />
                {t('shareLink.copied')}
              </>
            ) : (
              <>
                <Copy className="h-4 w-4" />
                {t('shareLink.copy')}
              </>
            )}
          </Button>
          {/* Social share buttons */}
          <div className="flex items-center gap-1">
            <Button
              variant="outline"
              size="sm"
              onClick={() => {
                const label = canvasName
                  ? t('shareLink.twitterTextWithName', { name: canvasName })
                  : t('shareLink.twitterText');
                const text = encodeURIComponent(label);
                const url = encodeURIComponent(shareUrl);
                window.open(`https://x.com/intent/tweet?text=${text}&url=${url}`, '_blank', 'noopener,width=550,height=420');
              }}
              title="Share on X (Twitter)"
              disabled={linkDisabled}
              className="px-2"
            >
              {/* eslint-disable-next-line deprecation/deprecation -- lucide v1.0 시점에 simpleicons SVG로 교체 */}
              <Twitter className="h-4 w-4" />
            </Button>
            <Button
              variant="outline"
              size="sm"
              onClick={() => {
                const url = encodeURIComponent(shareUrl);
                window.open(`https://www.linkedin.com/sharing/share-offsite/?url=${url}`, '_blank', 'noopener,width=550,height=420');
              }}
              title="Share on LinkedIn"
              disabled={linkDisabled}
              className="px-2"
            >
              {/* eslint-disable-next-line deprecation/deprecation -- lucide v1.0 시점에 simpleicons SVG로 교체 */}
              <Linkedin className="h-4 w-4" />
            </Button>
            <Button
              variant="outline"
              size="sm"
              onClick={async () => {
                setIsKakaoSharing(true);
                try {
                  const title = canvasName ? `${canvasName} — D-Sket Canvas` : 'D-Sket Canvas';
                  await shareViaKakao(shareUrl, title, t('shareLink.kakaoDesc'));
                } catch (error) {
                  logger.error('Kakao share failed:', error);
                } finally {
                  setIsKakaoSharing(false);
                }
              }}
              title="Share on KakaoTalk"
              disabled={isKakaoSharing}
              className="px-2"
            >
              {isKakaoSharing ? (
                <Spinner size="xs" />
              ) : (
                <KakaoIcon className="h-4 w-4" />
              )}
            </Button>
          </div>
        </div>
      </div>

      {/* Link info */}
      <div className="flex flex-wrap items-center gap-4 text-xs text-[var(--color-text-tertiary)]">
        {/* Role */}
        <div className="flex items-center gap-1.5">
          {roleIcons[link.role]}
          <span>{CANVAS_ROLE_LABELS[link.role]}</span>
        </div>

        {/* Password protected */}
        {link.isPasswordProtected && (
          <div className="flex items-center gap-1.5">
            <Lock className="h-3.5 w-3.5" />
            <span>{t('shareLink.passwordProtected')}</span>
          </div>
        )}

        {/* Expiration */}
        {link.expiresAt && (
          <div
            className={cn(
              'flex items-center gap-1.5',
              expired && 'text-error-500'
            )}
          >
            <Calendar className="h-3.5 w-3.5" />
            <span>
              {expired ? t('shareLink.expired') : t('shareLink.expires', { date: formatDate(link.expiresAt) })}
            </span>
          </div>
        )}

        {/* Usage count */}
        <div className="flex items-center gap-1.5">
          <Users className="h-3.5 w-3.5" />
          <span>
            {t('shareLink.uses', { count: link.useCount, max: link.maxUses ? `/ ${link.maxUses}` : '' })}
          </span>
        </div>
      </div>

      {/* Actions */}
      {(onUpdate || onDelete) && (
        <div className="flex items-center justify-between mt-4 pt-3 border-t border-[var(--color-border)]">
          {/* Active toggle */}
          {onUpdate && (
            <div className="flex items-center gap-2">
              <Switch
                size="sm"
                checked={link.isActive}
                onCheckedChange={handleToggleActive}
                disabled={isUpdating}
              />
              <span className="text-sm text-[var(--color-text-secondary)]">
                {link.isActive ? t('shareLink.active') : t('shareLink.inactive')}
              </span>
            </div>
          )}

          {/* More actions */}
          <DropdownMenu.Root>
            <DropdownMenu.Trigger asChild>
              <button
                className={cn(
                  'rounded-lg p-2 text-[var(--color-text-tertiary)]',
                  'hover:bg-[var(--color-hover)] transition-colors'
                )}
              >
                <MoreVertical className="h-4 w-4" />
              </button>
            </DropdownMenu.Trigger>

            <DropdownMenu.Portal>
              <DropdownMenu.Content
                className={cn(
                  'z-50 min-w-[140px] rounded-lg border border-[var(--color-border)]',
                  'bg-[var(--color-surface)] p-1.5 shadow-lg'
                )}
                sideOffset={4}
                align="end"
              >
                {onDelete && (
                  <DropdownMenu.Item
                    className={cn(
                      'flex items-center gap-2 rounded-md px-3 py-2 cursor-pointer transition-colors',
                      'text-error-500 hover:bg-error-50 dark:hover:bg-error-950',
                      'focus:outline-none focus:bg-error-50 dark:focus:bg-error-950'
                    )}
                    onSelect={handleDelete}
                    disabled={isDeleting}
                  >
                    {isDeleting ? (
                      <Spinner size="xs" variant="error" />
                    ) : (
                      <Trash2 className="h-4 w-4" />
                    )}
                    <span className="text-sm">{t('shareLink.deleteLink')}</span>
                  </DropdownMenu.Item>
                )}
              </DropdownMenu.Content>
            </DropdownMenu.Portal>
          </DropdownMenu.Root>
        </div>
      )}
    </div>
  );
});

export default ShareLinkCard;
