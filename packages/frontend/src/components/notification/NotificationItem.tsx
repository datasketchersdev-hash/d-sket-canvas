/**
 * NotificationItem Component
 * Displays a single notification
 */

import { memo, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  MessageCircle,
  AtSign,
  Smile,
  Share2,
  Users,
  Building,
  Bell,
} from 'lucide-react';
import { cn } from '@/lib/utils';
import type { Notification, NotificationType } from '@/lib/api/notification';
import { getNotificationLink, formatNotificationTime } from '@/lib/api/notification';
import { getInitials } from '@d-sket/design-system';

export interface NotificationItemProps {
  notification: Notification;
  onClick?: (notification: Notification) => void;
  onMarkAsRead?: (id: string) => Promise<void>;
}

// Icon map for notification types
const NOTIFICATION_ICONS: Record<NotificationType, React.ElementType> = {
  comment_reply: MessageCircle,
  comment_mention: AtSign,
  comment_reaction: Smile,
  canvas_shared: Share2,
  team_invite: Users,
  workspace_invite: Building,
  system: Bell,
};

function ActorAvatar({ actorName }: { actorName: string }) {
  const initials = getInitials(actorName);
  return (
    <span className="flex h-5 w-5 flex-shrink-0 items-center justify-center rounded-full bg-primary-200 text-[9px] font-semibold text-primary-700 dark:bg-primary-800 dark:text-primary-200">
      {initials}
    </span>
  );
}

export const NotificationItem = memo(function NotificationItem({
  notification,
  onClick,
  onMarkAsRead,
}: NotificationItemProps) {
  const navigate = useNavigate();
  const Icon = NOTIFICATION_ICONS[notification.type];

  const handleClick = useCallback(async () => {
    // Mark as read if unread
    if (!notification.isRead && onMarkAsRead) {
      await onMarkAsRead(notification.id);
    }

    // Call onClick handler
    onClick?.(notification);

    // Navigate to link if available
    const link = getNotificationLink(notification);
    if (link) {
      navigate(link);
    }
  }, [notification, onClick, onMarkAsRead, navigate]);

  return (
    <button
      type="button"
      onClick={handleClick}
      className={cn(
        'flex w-full items-start gap-3 rounded-xl border border-[var(--color-border)] p-3 text-left transition-colors',
        'bg-[var(--color-surface)] hover:bg-[var(--color-surface-hover)]',
        'focus-visible:outline focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-[var(--color-button-focus)]',
      )}
    >
      {/* Icon */}
      <span className="flex size-9 shrink-0 items-center justify-center rounded-full bg-[var(--color-surface-hover)] text-[var(--color-text-secondary)]">
        <Icon className="size-4" aria-hidden="true" />
      </span>

      {/* Content */}
      <span className="min-w-0 flex-1 [overflow-wrap:anywhere]">
        <span className="flex items-start justify-between gap-2">
          <span
            className={cn(
              'text-sm',
              notification.isRead
                ? 'text-[var(--color-text-secondary)]'
                : 'text-[var(--color-text-primary)] font-medium'
            )}
          >
            {notification.title}
          </span>
          {!notification.isRead && (
            <span className="mt-1.5 size-2 shrink-0 rounded-full bg-[var(--color-primary)]" />
          )}
        </span>

        {notification.message && (
          <span className="mt-0.5 line-clamp-2 text-xs text-[var(--color-text-secondary)]">
            {notification.message}
          </span>
        )}

        <span className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1">
          {notification.data.actorName && (
            <span className="flex items-center gap-1 text-xs text-[var(--color-text-tertiary)]">
              <ActorAvatar actorName={notification.data.actorName} />
              {notification.data.actorName}
            </span>
          )}
          <span className="text-xs text-[var(--color-text-tertiary)]">
            {formatNotificationTime(notification.createdAt)}
          </span>
        </span>
      </span>
    </button>
  );
});

export default NotificationItem;
