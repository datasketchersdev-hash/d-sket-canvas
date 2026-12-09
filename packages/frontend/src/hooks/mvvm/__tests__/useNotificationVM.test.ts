import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderHook, act, waitFor } from '@testing-library/react';

import { useNotificationVM } from '../useNotificationVM';

type MockNotification = {
  id: string;
  type: 'comment_reply';
  title: string;
  isRead: boolean;
  createdAt: string;
  message?: string;
  data: Record<string, unknown>;
  priority: 'low';
};

const mockGetUnreadCount = vi.fn();
const mockList = vi.fn();
const mockMarkOneAsRead = vi.fn();
const mockMarkAllAsRead = vi.fn();

vi.mock('@/lib/logger', () => ({
  logger: {
    error: vi.fn(),
  },
}));

vi.mock('@/lib/api/notification', () => ({
  notificationApi: {
    getUnreadCount: (...args: unknown[]) => mockGetUnreadCount(...args),
    list: (...args: unknown[]) => mockList(...args),
    markOneAsRead: (...args: unknown[]) => mockMarkOneAsRead(...args),
    markAllAsRead: (...args: unknown[]) => mockMarkAllAsRead(...args),
  },
}));

const commentNotification: MockNotification = {
  id: 'n1',
  type: 'comment_reply',
  title: 'test',
  isRead: false,
  createdAt: '2026-01-01T00:00:00.000Z',
  message: 'hello',
  data: {},
  priority: 'low',
};

const makeNotification = (id: string, isRead = false): MockNotification => ({
  ...commentNotification,
  id,
  isRead,
});

describe('useNotificationVM', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockGetUnreadCount.mockResolvedValue({ count: 0 });
    mockList.mockResolvedValue({
      items: [],
      total: 0,
      page: 1,
      limit: 10,
      totalPages: 1,
      unreadCount: 0,
    });
    mockMarkOneAsRead.mockResolvedValue(makeNotification('n1', true));
    mockMarkAllAsRead.mockResolvedValue({ affected: 0 });
  });

  it('initializes with empty notifications and clean status', () => {
    const { result } = renderHook(() => useNotificationVM());

    expect(result.current.notifications).toEqual([]);
    expect(result.current.unreadCount).toBe(0);
    expect(result.current.isLoading).toBe(false);
    expect(result.current.hasMore).toBe(false);
    expect(result.current.page).toBe(1);
  });

  it('loads unread count from API', async () => {
    mockGetUnreadCount.mockResolvedValue({ count: 4 });
    const { result } = renderHook(() => useNotificationVM());

    await act(async () => {
      await result.current.fetchUnreadCount();
    });

    expect(mockGetUnreadCount).toHaveBeenCalledTimes(1);
    expect(result.current.unreadCount).toBe(4);
  });

  it('loads first notifications page', async () => {
    mockList.mockResolvedValue({
      items: [makeNotification('n1'), makeNotification('n2')],
      total: 3,
      page: 1,
      limit: 10,
      totalPages: 2,
      unreadCount: 2,
    });

    const { result } = renderHook(() => useNotificationVM());

    await act(async () => {
      await result.current.fetchNotifications({ pageNum: 1, append: false });
    });

    expect(mockList).toHaveBeenCalledWith({
      page: 1,
      limit: 10,
    });
    expect(result.current.notifications).toHaveLength(2);
    expect(result.current.unreadCount).toBe(2);
    expect(result.current.hasMore).toBe(true);
    expect(result.current.page).toBe(1);
  });

  it('appends notifications when append=true', async () => {
    mockList
      .mockResolvedValueOnce({
        items: [makeNotification('n1')],
        total: 2,
        page: 1,
        limit: 10,
        totalPages: 2,
        unreadCount: 2,
      })
      .mockResolvedValueOnce({
        items: [makeNotification('n2')],
        total: 2,
        page: 2,
        limit: 10,
        totalPages: 2,
        unreadCount: 1,
      });

    const { result } = renderHook(() => useNotificationVM());

    await act(async () => {
      await result.current.fetchNotifications({ pageNum: 1, append: false });
    });
    await act(async () => {
      await result.current.fetchNotifications({ pageNum: 2, append: true });
    });

    expect(result.current.notifications).toEqual([makeNotification('n1'), makeNotification('n2')]);
    expect(result.current.hasMore).toBe(false);
    expect(result.current.page).toBe(2);
  });

  it('marks one notification as read and decreases unread count', async () => {
    mockList.mockResolvedValue({
      items: [makeNotification('n1', false), makeNotification('n2', true)],
      total: 2,
      page: 1,
      limit: 10,
      totalPages: 1,
      unreadCount: 1,
    });
    mockMarkOneAsRead.mockResolvedValue(makeNotification('n1', true));

    const { result } = renderHook(() => useNotificationVM());

    await act(async () => {
      await result.current.fetchNotifications({ pageNum: 1, append: false });
    });

    await act(async () => {
      await result.current.markOneAsRead('n1');
    });

    expect(mockMarkOneAsRead).toHaveBeenCalledWith('n1');
    expect(result.current.unreadCount).toBe(0);
    expect(result.current.notifications[0].isRead).toBe(true);
    expect(result.current.notifications[1].isRead).toBe(true);
  });

  it('marks all notifications as read and resets unread count', async () => {
    mockList.mockResolvedValue({
      items: [makeNotification('n1', false), makeNotification('n2', false)],
      total: 2,
      page: 1,
      limit: 10,
      totalPages: 1,
      unreadCount: 2,
    });

    const { result } = renderHook(() => useNotificationVM());

    await act(async () => {
      await result.current.fetchNotifications({ pageNum: 1, append: false });
    });

    await act(async () => {
      await result.current.markAllAsRead();
    });

    expect(mockMarkAllAsRead).toHaveBeenCalledTimes(1);
    expect(result.current.unreadCount).toBe(0);
    expect(result.current.notifications.every((notification) => notification.isRead)).toBe(true);
  });

  it('resets loading state even when fetchNotifications fails', async () => {
    mockList.mockRejectedValue(new Error('network'));
    const { result } = renderHook(() => useNotificationVM());

    await act(async () => {
      await expect(result.current.fetchNotifications({ pageNum: 1 })).rejects.toThrow('network');
    });

    await waitFor(() => expect(result.current.isLoading).toBe(false));
    expect(result.current.notifications).toEqual([]);
  });
});
