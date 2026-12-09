/**
 * NotificationBell Component
 * Header icon with unread count badge and dropdown
 */

import { memo, useState, useCallback, useEffect, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import { Bell, Check } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { cn } from '@/lib/utils';
import { Button } from '@d-sket/design-system';
import type { Notification } from '@/lib/api/notification';
import NotificationItem from './NotificationItem';
import { Spinner } from '@/components/common/Loaders';
import { useNotificationVM } from '@/hooks/mvvm/useNotificationVM';
import { logger } from '@/lib/logger';

export interface NotificationBellProps {
  className?: string;
  pollInterval?: number; // in milliseconds
}

export const NotificationBell = memo(function NotificationBell({
  className,
  pollInterval = 30000, // 30 seconds default
}: NotificationBellProps) {
  const { t } = useTranslation('common');
  const navigate = useNavigate();
  const [isOpen, setIsOpen] = useState(false);
  const dropdownRef = useRef<HTMLDivElement>(null);
  const {
    notifications,
    unreadCount,
    isLoading,
    hasMore,
    page,
    fetchUnreadCount,
    fetchNotifications,
    markOneAsRead,
    markAllAsRead,
  } = useNotificationVM();

  // Poll for unread count
  useEffect(() => {
    const refreshUnreadCount = async () => {
      try {
        await fetchUnreadCount();
      } catch (error) {
        logger.error('Failed to fetch unread notifications:', error);
      }
    };

    refreshUnreadCount();

    const interval = setInterval(() => {
      void refreshUnreadCount();
    }, pollInterval);
    return () => clearInterval(interval);
  }, [fetchUnreadCount, pollInterval]);

  // Fetch notifications when dropdown opens
  useEffect(() => {
    if (isOpen) {
      const loadNotifications = async () => {
        try {
          await fetchNotifications({ pageNum: 1, append: false });
        } catch (error) {
          logger.error('Failed to load notifications:', error);
        }
      };
      loadNotifications();
    }
  }, [isOpen, fetchNotifications]);

  // Close on click outside
  useEffect(() => {
    function handleClickOutside(event: MouseEvent) {
      if (
        dropdownRef.current &&
        !dropdownRef.current.contains(event.target as Node)
      ) {
        setIsOpen(false);
      }
    }

    if (isOpen) {
      document.addEventListener('mousedown', handleClickOutside);
    }

    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, [isOpen]);

  // Close on escape
  useEffect(() => {
    function handleEscape(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        setIsOpen(false);
      }
    }

    if (isOpen) {
      document.addEventListener('keydown', handleEscape);
    }

    return () => document.removeEventListener('keydown', handleEscape);
  }, [isOpen]);

  // Mark one as read
  const handleMarkOneAsRead = useCallback(
    async (id: string) => {
      try {
        await markOneAsRead(id);
      } catch (error) {
        logger.error('Failed to mark notification as read:', error);
      }
    },
    [markOneAsRead]
  );

  // Mark all as read
  const handleMarkAllAsRead = useCallback(async () => {
    try {
      await markAllAsRead();
    } catch (error) {
      logger.error('Failed to mark all notifications as read:', error);
    }
  }, [markAllAsRead]);

  // Load more
  const handleLoadMore = useCallback(async () => {
    if (!isLoading && hasMore) {
      try {
        await fetchNotifications({ pageNum: page + 1, append: true });
      } catch (error) {
        logger.error('Failed to load more notifications:', error);
      }
    }
  }, [isLoading, hasMore, page, fetchNotifications]);

  // Handle notification click
  const handleNotificationClick = useCallback((_notification: Notification) => {
    setIsOpen(false);
  }, []);

  return (
    <div className={cn('sm:relative', className)} ref={dropdownRef}>
      {/* Bell button */}
      <Button
        variant="ghost"
        size="icon"
        onClick={() => setIsOpen(!isOpen)}
        className="relative"
        aria-label={`Notifications${unreadCount > 0 ? ` (${unreadCount} unread)` : ''}`}
      >
        <Bell className="h-5 w-5" />
        {unreadCount > 0 && (
          <span
            className={cn(
              'absolute -right-0.5 -top-0.5 flex items-center justify-center',
              'min-w-[18px] h-[18px] rounded-full px-1',
              'bg-error-500 text-white text-xs font-medium',
              'animate-in zoom-in-50 duration-200'
            )}
          >
            {unreadCount > 99 ? '99+' : unreadCount}
          </span>
        )}
      </Button>

      {/* Dropdown */}
      {isOpen && (
        <div
          className={cn(
            'absolute inset-x-4 top-full z-50 mt-2 sm:left-auto sm:right-0 sm:w-[380px]',
            'max-h-[min(30rem,calc(100dvh-5rem))] overflow-hidden',
            'rounded-2xl border border-[var(--color-border-strong)]',
            'bg-[var(--color-surface)] shadow-lg',
            'flex flex-col',
            'animate-in fade-in-0 zoom-in-95 slide-in-from-top-2 duration-200'
          )}
        >
          {/* Header */}
          <div className="flex shrink-0 items-center justify-between gap-2 border-b border-[var(--color-border)] px-4 py-3">
            <h3 className="text-sm font-semibold text-[var(--color-text-primary)]">
              {t('notification.title')}
            </h3>
            <div className="flex items-center gap-1">
              {unreadCount > 0 && (
                <Button
                  variant="ghost"
                  size="xs"
                  onClick={handleMarkAllAsRead}
                  className="text-[var(--color-button-selected-foreground)]"
                >
                  <Check className="h-3.5 w-3.5" />
                  {t('notification.markAllRead')}
                </Button>
              )}
            </div>
          </div>

          {/* Notifications list */}
          <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain">
            {isLoading && notifications.length === 0 ? (
              <div className="flex items-center justify-center py-12">
                <Spinner size="md" />
              </div>
            ) : notifications.length === 0 ? (
              <div className="flex flex-col items-center justify-center py-12 text-center px-4">
                <Bell className="h-10 w-10 text-[var(--color-text-tertiary)]" />
                <p className="mt-3 text-sm text-[var(--color-text-secondary)]">
                  {t('notification.noNotifications')}
                </p>
                <p className="mt-1 text-xs text-[var(--color-text-tertiary)]">
                  {t('notification.allCaughtUp')}
                </p>
              </div>
            ) : (
              <div className="flex flex-col gap-2 p-2">
                {notifications.map((notification) => (
                  <NotificationItem
                    key={notification.id}
                    notification={notification}
                    onClick={handleNotificationClick}
                    onMarkAsRead={handleMarkOneAsRead}
                  />
                ))}

                {/* Load more */}
                {hasMore && (
                  <div className="p-3">
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={handleLoadMore}
                      isLoading={isLoading}
                      className="w-full"
                    >
                      {t('notification.loadMore')}
                    </Button>
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Footer */}
          {notifications.length > 0 && (
            <div className="shrink-0 border-t border-[var(--color-border)] p-2">
              <Button
                variant="ghost"
                size="sm"
                className="w-full justify-center text-[var(--color-text-secondary)]"
                onClick={() => {
                  setIsOpen(false);
                  // #599: Use navigate() instead of window.location.href to preserve SPA state
                  navigate('/notifications');
                }}
              >
                {t('notification.viewAll')}
              </Button>
            </div>
          )}
        </div>
      )}
    </div>
  );
});

export default NotificationBell;
