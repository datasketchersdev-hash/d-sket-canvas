/**
 * Notification ViewModel
 * 알림 목록/카운트 조회 및 읽음 처리 상태/핸들러를 분리.
 */
import { useCallback, useState } from 'react';

import { notificationApi, type Notification, type QueryNotificationsDto } from '@/lib/api/notification';
import { logger } from '@/lib/logger';

interface FetchNotificationsOptions {
  pageNum?: number;
  append?: boolean;
}

export interface UseNotificationVMResult {
  notifications: Notification[];
  unreadCount: number;
  isLoading: boolean;
  hasMore: boolean;
  page: number;
  fetchUnreadCount: () => Promise<void>;
  fetchNotifications: (options?: FetchNotificationsOptions) => Promise<void>;
  markOneAsRead: (id: string) => Promise<void>;
  markAllAsRead: () => Promise<void>;
}

const DEFAULT_NOTIFICATION_LIMIT = 10;

export function useNotificationVM(): UseNotificationVMResult {
  const [notifications, setNotifications] = useState<Notification[]>([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [isLoading, setIsLoading] = useState(false);
  const [hasMore, setHasMore] = useState(false);
  const [page, setPage] = useState(1);

  const fetchUnreadCount = useCallback(async () => {
    try {
      const response = await notificationApi.getUnreadCount();
      setUnreadCount(response.count);
    } catch (error) {
      logger.error('Failed to fetch unread count:', error);
      throw error;
    }
  }, []);

  const fetchNotifications = useCallback(async (options: FetchNotificationsOptions = {}) => {
    const pageNum = options.pageNum ?? 1;
    const append = options.append ?? false;

    setIsLoading(true);

    const query: QueryNotificationsDto = {
      page: pageNum,
      limit: DEFAULT_NOTIFICATION_LIMIT,
    };

    try {
      const response = await notificationApi.list(query);

      if (append) {
        setNotifications((prev) => [...prev, ...response.items]);
      } else {
        setNotifications(response.items);
      }

      setUnreadCount(response.unreadCount);
      setHasMore(pageNum < response.totalPages);
      setPage(pageNum);
    } catch (error) {
      logger.error('Failed to fetch notifications:', error);
      throw error;
    } finally {
      setIsLoading(false);
    }
  }, []);

  const markOneAsRead = useCallback(async (id: string) => {
    try {
      await notificationApi.markOneAsRead(id);
      setNotifications((prev) => prev.map((n) => (n.id === id ? { ...n, isRead: true } : n)));
      setUnreadCount((prev) => Math.max(0, prev - 1));
    } catch (error) {
      logger.error('Failed to mark notification as read:', error);
      throw error;
    }
  }, []);

  const markAllAsRead = useCallback(async () => {
    try {
      await notificationApi.markAllAsRead();
      setNotifications((prev) => prev.map((n) => ({ ...n, isRead: true })));
      setUnreadCount(0);
    } catch (error) {
      logger.error('Failed to mark all notifications as read:', error);
      throw error;
    }
  }, []);

  return {
    notifications,
    unreadCount,
    isLoading,
    hasMore,
    page,
    fetchUnreadCount,
    fetchNotifications,
    markOneAsRead,
    markAllAsRead,
  };
}
