/**
 * Notification API Client
 * API client for notification management
 */

import { api } from './client';
import { buildQueryString } from '@/lib/utils/buildQueryString';

// Types
export type NotificationType =
  | 'comment_reply'
  | 'comment_mention'
  | 'comment_reaction'
  | 'canvas_shared'
  | 'team_invite'
  | 'workspace_invite'
  | 'system';

export type NotificationPriority = 'low' | 'normal' | 'high';

export interface NotificationData {
  actorId?: string;
  actorName?: string;
  commentId?: string;
  parentCommentId?: string;
  canvasId?: string;
  canvasName?: string;
  commentContent?: string;
  emoji?: string;
  role?: string;
  teamId?: string;
  teamName?: string;
  workspaceId?: string;
  workspaceName?: string;
  link?: string;
  [key: string]: unknown;
}

export interface Notification {
  id: string;
  type: NotificationType;
  title: string;
  message?: string;
  data: NotificationData;
  priority: NotificationPriority;
  isRead: boolean;
  readAt?: string;
  createdAt: string;
}

export interface NotificationListResponse {
  items: Notification[];
  total: number;
  unreadCount: number;
  page: number;
  limit: number;
  totalPages: number;
}

export interface QueryNotificationsDto {
  type?: NotificationType;
  isRead?: boolean;
  page?: number;
  limit?: number;
}

export interface MarkAsReadDto {
  ids?: string[];
}

export interface UnreadCountResponse {
  count: number;
}

// Notification type icons/colors
export const NOTIFICATION_TYPE_CONFIG: Record<NotificationType, { icon: string; color: string }> = {
  comment_reply: { icon: 'MessageCircle', color: 'text-blue-500' },
  comment_mention: { icon: 'AtSign', color: 'text-purple-500' },
  comment_reaction: { icon: 'Smile', color: 'text-yellow-500' },
  canvas_shared: { icon: 'Share2', color: 'text-green-500' },
  team_invite: { icon: 'Users', color: 'text-indigo-500' },
  workspace_invite: { icon: 'Building', color: 'text-teal-500' },
  system: { icon: 'Bell', color: 'text-gray-500' },
};

/**
 * List notifications for current user
 */
export async function listNotifications(
  options?: QueryNotificationsDto
): Promise<NotificationListResponse> {
  // #838: buildQueryString 유틸 사용
  const qs = buildQueryString({
    type: options?.type,
    isRead: options?.isRead,
    page: options?.page,
    limit: options?.limit,
  });
  return api.get<NotificationListResponse>(`/notifications${qs}`);
}

/**
 * Get unread notification count
 */
export async function getUnreadCount(): Promise<UnreadCountResponse> {
  return api.get<UnreadCountResponse>('/notifications/unread-count');
}

/**
 * Mark notifications as read
 */
export async function markAsRead(ids?: string[]): Promise<{ affected: number }> {
  return api.post<{ affected: number }>('/notifications/mark-read', { ids });
}

/**
 * Mark a single notification as read
 */
export async function markOneAsRead(id: string): Promise<Notification> {
  return api.post<Notification>(`/notifications/${id}/read`);
}

/**
 * Mark all notifications as read
 */
export async function markAllAsRead(): Promise<{ affected: number }> {
  return api.post<{ affected: number }>('/notifications/mark-read', {});
}

/**
 * Get notification link (navigable URL)
 */
export function getNotificationLink(notification: Notification): string | null {
  if (notification.data.link) {
    return notification.data.link;
  }

  switch (notification.type) {
    case 'comment_reply':
    case 'comment_mention':
    case 'comment_reaction':
      if (notification.data.canvasId && notification.data.commentId) {
        return `/canvas/${notification.data.canvasId}?comment=${notification.data.commentId}`;
      }
      break;
    case 'canvas_shared':
      if (notification.data.canvasId) {
        return `/canvas/${notification.data.canvasId}`;
      }
      break;
    case 'team_invite':
      if (notification.data.teamId) {
        return `/team/${notification.data.teamId}`;
      }
      break;
    case 'workspace_invite':
      if (notification.data.workspaceId) {
        return `/workspace/${notification.data.workspaceId}`;
      }
      break;
  }

  return null;
}

/**
 * #564: Format notification time — delegates to i18n-aware formatRelativeTime from utils
 */
import { formatRelativeTime } from '@/lib/utils';
export const formatNotificationTime = formatRelativeTime;

// Export API namespace
export const notificationApi = {
  list: listNotifications,
  getUnreadCount,
  markAsRead,
  markOneAsRead,
  markAllAsRead,
  getNotificationLink,
  formatNotificationTime,
};
