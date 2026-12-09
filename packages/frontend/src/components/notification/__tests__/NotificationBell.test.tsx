import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';

import { NotificationBell } from '../NotificationBell';

const mockFetchUnreadCount = vi.fn();
const mockFetchNotifications = vi.fn();
const mockMarkOneAsRead = vi.fn();
const mockMarkAllAsRead = vi.fn();
const mockNavigate = vi.fn();
const { mockLoggerError } = vi.hoisted(() => ({ mockLoggerError: vi.fn() }));

vi.mock('@/hooks/mvvm/useNotificationVM', () => ({
  useNotificationVM: () => ({
    notifications: [
      {
        id: 'n1',
        type: 'comment_reply',
        title: 'reply from Alex',
        isRead: false,
        createdAt: '2026-01-01T00:00:00.000Z',
        data: {},
        priority: 'low',
      },
    ],
    unreadCount: 1,
    isLoading: false,
    hasMore: false,
    page: 1,
    fetchUnreadCount: mockFetchUnreadCount,
    fetchNotifications: mockFetchNotifications,
    markOneAsRead: mockMarkOneAsRead,
    markAllAsRead: mockMarkAllAsRead,
  }),
}));

vi.mock('@/lib/logger', () => ({
  logger: {
    error: mockLoggerError,
  },
}));

vi.mock('react-router-dom', () => ({
  useNavigate: () => mockNavigate,
}));

vi.mock('react-i18next', () => ({
  initReactI18next: { type: '3rdParty', init: vi.fn() },
  useTranslation: () => ({ t: (key: string) => key }),
}));

vi.mock('@/components/notification/NotificationItem', () => {
  const MockNotificationItem = ({
    notification,
    onMarkAsRead,
  }: {
    notification: { id: string; title: string };
    onMarkAsRead: (id: string) => void;
  }) => (
    <button type="button" onClick={() => onMarkAsRead(notification.id)}>
      {notification.title}
    </button>
  );

  return {
    __esModule: true,
    default: MockNotificationItem,
    NotificationItem: MockNotificationItem,
  };
});

describe('NotificationBell', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('renders bell button with unread badge', () => {
    render(<NotificationBell />);
    expect(screen.getByRole('button', { name: /Notifications \(1 unread\)/ })).toBeTruthy();
  });

  it('fetches notifications when opened and allows mark-all action', async () => {
    render(<NotificationBell />);

    fireEvent.click(screen.getByRole('button', { name: /Notifications/i }));

    expect(screen.getByText('reply from Alex')).toBeTruthy();

    await waitFor(() => {
      expect(mockFetchNotifications).toHaveBeenCalledWith({ pageNum: 1, append: false });
    });

    fireEvent.click(screen.getByRole('button', { name: 'notification.markAllRead' }));
    expect(mockMarkAllAsRead).toHaveBeenCalled();
  });

  it('delegates single notification read action to VM', () => {
    render(<NotificationBell />);

    fireEvent.click(screen.getByRole('button', { name: /Notifications/i }));
    fireEvent.click(screen.getByRole('button', { name: 'reply from Alex' }));

    expect(mockMarkOneAsRead).toHaveBeenCalledWith('n1');
  });
});
