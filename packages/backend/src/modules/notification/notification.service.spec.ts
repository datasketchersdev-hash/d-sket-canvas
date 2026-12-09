import { Test, TestingModule } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { NotFoundException } from '@nestjs/common';

import { NotificationService } from './notification.service';
import {
  Notification,
  NotificationType,
  NotificationPriority,
} from '../../entities/notification.entity';
import { QueryNotificationsDto } from './dto';

describe('NotificationService', () => {
  let service: NotificationService;
  let notificationRepository: jest.Mocked<Repository<Notification>>;

  const mockUserId = 'user-123';
  const mockNotificationId = 'notif-123';

  const mockNotification = {
    id: mockNotificationId,
    userId: mockUserId,
    type: NotificationType.COMMENT_REPLY,
    title: 'Test Notification',
    message: 'Test message',
    data: { actorName: 'John', commentId: 'comment-123' },
    priority: NotificationPriority.NORMAL,
    isRead: false,
    readAt: null,
    emailSent: false,
    emailSentAt: null,
    expiresAt: null,
    createdAt: new Date(),
  } as Notification;

  const createMockQueryBuilder = () => {
    const mockQueryBuilder = {
      where: jest.fn().mockReturnThis(),
      andWhere: jest.fn().mockReturnThis(),
      orderBy: jest.fn().mockReturnThis(),
      skip: jest.fn().mockReturnThis(),
      take: jest.fn().mockReturnThis(),
      getManyAndCount: jest.fn(),
      update: jest.fn().mockReturnThis(),
      set: jest.fn().mockReturnThis(),
      execute: jest.fn(),
    };
    return mockQueryBuilder as any;
  };

  beforeEach(async () => {
    const mockRepository = {
      create: jest.fn(),
      save: jest.fn(),
      findOne: jest.fn(),
      find: jest.fn(),
      count: jest.fn(),
      delete: jest.fn(),
      createQueryBuilder: jest.fn(),
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        NotificationService,
        {
          provide: getRepositoryToken(Notification),
          useValue: mockRepository,
        },
      ],
    }).compile();

    service = module.get<NotificationService>(NotificationService);
    notificationRepository = module.get(getRepositoryToken(Notification));
  });

  afterEach(() => {
    jest.clearAllMocks();
  });

  describe('createNotification', () => {
    it('should create a notification with default options', async () => {
      notificationRepository.create.mockReturnValue(mockNotification);
      notificationRepository.save.mockResolvedValue(mockNotification);

      const result = await service.createNotification(
        mockUserId,
        NotificationType.COMMENT_REPLY,
        'Test Notification',
      );

      expect(result).toBeDefined();
      expect(result.userId).toBe(mockUserId);
      expect(result.type).toBe(NotificationType.COMMENT_REPLY);
      expect(result.title).toBe('Test Notification');
      expect(notificationRepository.create).toHaveBeenCalledWith({
        userId: mockUserId,
        type: NotificationType.COMMENT_REPLY,
        title: 'Test Notification',
        message: null,
        data: {},
        priority: NotificationPriority.NORMAL,
        expiresAt: null,
      });
      expect(notificationRepository.save).toHaveBeenCalled();
    });

    it('should create a notification with custom options', async () => {
      const expiresAt = new Date(Date.now() + 24 * 60 * 60 * 1000);
      const customNotification = {
        ...mockNotification,
        message: 'Custom message',
        priority: NotificationPriority.HIGH,
        expiresAt,
      };

      notificationRepository.create.mockReturnValue(customNotification);
      notificationRepository.save.mockResolvedValue(customNotification);

      const result = await service.createNotification(
        mockUserId,
        NotificationType.COMMENT_MENTION,
        'Mention Notification',
        { commentId: 'comment-123' },
        {
          message: 'Custom message',
          priority: NotificationPriority.HIGH,
          expiresAt,
        },
      );

      expect(result.message).toBe('Custom message');
      expect(result.priority).toBe(NotificationPriority.HIGH);
      expect(result.expiresAt).toBe(expiresAt);
      expect(notificationRepository.create).toHaveBeenCalledWith({
        userId: mockUserId,
        type: NotificationType.COMMENT_MENTION,
        title: 'Mention Notification',
        message: 'Custom message',
        data: { commentId: 'comment-123' },
        priority: NotificationPriority.HIGH,
        expiresAt,
      });
    });
  });

  describe('notifyCommentReply', () => {
    it('should create a comment reply notification', async () => {
      notificationRepository.create.mockReturnValue(mockNotification);
      notificationRepository.save.mockResolvedValue(mockNotification);

      const result = await service.notifyCommentReply(
        mockUserId,
        'John Doe',
        'actor-123',
        'comment-456',
        'comment-123',
        'canvas-789',
        'My Canvas',
        'This is a reply to your comment',
      );

      expect(result).toBeDefined();
      expect(notificationRepository.create).toHaveBeenCalledWith(
        expect.objectContaining({
          type: NotificationType.COMMENT_REPLY,
          title: 'John Doe replied to your comment',
          data: expect.objectContaining({
            actorId: 'actor-123',
            actorName: 'John Doe',
            commentId: 'comment-456',
            parentCommentId: 'comment-123',
            canvasId: 'canvas-789',
            canvasName: 'My Canvas',
          }),
        }),
      );
    });
  });

  describe('notifyMention', () => {
    it('should create a mention notification with HIGH priority', async () => {
      notificationRepository.create.mockReturnValue(mockNotification);
      notificationRepository.save.mockResolvedValue(mockNotification);

      const result = await service.notifyMention(
        mockUserId,
        'Jane Doe',
        'actor-456',
        'comment-789',
        'canvas-123',
        'Shared Canvas',
        'Hey @user check this out',
      );

      expect(result).toBeDefined();
      expect(notificationRepository.create).toHaveBeenCalledWith(
        expect.objectContaining({
          type: NotificationType.COMMENT_MENTION,
          title: 'Jane Doe mentioned you in a comment',
          priority: NotificationPriority.HIGH,
        }),
      );
    });
  });

  describe('notifyReaction', () => {
    it('should create a reaction notification with LOW priority', async () => {
      notificationRepository.create.mockReturnValue(mockNotification);
      notificationRepository.save.mockResolvedValue(mockNotification);

      const result = await service.notifyReaction(
        mockUserId,
        'Alice',
        'actor-789',
        '👍',
        'comment-111',
        'canvas-222',
        'Team Canvas',
      );

      expect(result).toBeDefined();
      expect(notificationRepository.create).toHaveBeenCalledWith(
        expect.objectContaining({
          type: NotificationType.COMMENT_REACTION,
          title: 'Alice reacted 👍 to your comment',
          priority: NotificationPriority.LOW,
          data: expect.objectContaining({
            emoji: '👍',
          }),
        }),
      );
    });
  });

  describe('notifyCanvasShared', () => {
    it('should create a canvas shared notification', async () => {
      notificationRepository.create.mockReturnValue(mockNotification);
      notificationRepository.save.mockResolvedValue(mockNotification);

      const result = await service.notifyCanvasShared(
        mockUserId,
        'Bob',
        'actor-999',
        'canvas-555',
        'Project Canvas',
        'editor',
      );

      expect(result).toBeDefined();
      expect(notificationRepository.create).toHaveBeenCalledWith(
        expect.objectContaining({
          type: NotificationType.CANVAS_SHARED,
          title: 'Bob shared "Project Canvas" with you',
          priority: NotificationPriority.HIGH,
          data: expect.objectContaining({
            role: 'editor',
          }),
        }),
      );
    });
  });

  describe('listNotifications', () => {
    it('should return paginated list of notifications', async () => {
      const mockQueryBuilder = createMockQueryBuilder();
      const notifications = [mockNotification];

      mockQueryBuilder.getManyAndCount.mockResolvedValue([notifications, 1]);
      notificationRepository.createQueryBuilder.mockReturnValue(mockQueryBuilder as any);
      notificationRepository.count.mockResolvedValue(0);

      const query: QueryNotificationsDto = { page: 1, limit: 20 };
      const result = await service.listNotifications(mockUserId, query);

      expect(result.items).toHaveLength(1);
      expect(result.total).toBe(1);
      expect(result.page).toBe(1);
      expect(result.limit).toBe(20);
      expect(result.totalPages).toBe(1);
      expect(result.unreadCount).toBe(0);
      expect(mockQueryBuilder.where).toHaveBeenCalledWith('notification.userId = :userId', {
        userId: mockUserId,
      });
    });

    it('should filter by type', async () => {
      const mockQueryBuilder = createMockQueryBuilder();
      mockQueryBuilder.getManyAndCount.mockResolvedValue([[], 0]);
      notificationRepository.createQueryBuilder.mockReturnValue(mockQueryBuilder as any);
      notificationRepository.count.mockResolvedValue(0);

      const query: QueryNotificationsDto = {
        type: NotificationType.COMMENT_REPLY,
      };
      await service.listNotifications(mockUserId, query);

      expect(mockQueryBuilder.andWhere).toHaveBeenCalledWith('notification.type = :type', {
        type: NotificationType.COMMENT_REPLY,
      });
    });

    it('should filter by read status', async () => {
      const mockQueryBuilder = createMockQueryBuilder();
      mockQueryBuilder.getManyAndCount.mockResolvedValue([[], 0]);
      notificationRepository.createQueryBuilder.mockReturnValue(mockQueryBuilder as any);
      notificationRepository.count.mockResolvedValue(0);

      const query: QueryNotificationsDto = { isRead: false };
      await service.listNotifications(mockUserId, query);

      expect(mockQueryBuilder.andWhere).toHaveBeenCalledWith('notification.isRead = :isRead', {
        isRead: false,
      });
    });

    it('should apply pagination with custom page and limit', async () => {
      const mockQueryBuilder = createMockQueryBuilder();
      mockQueryBuilder.getManyAndCount.mockResolvedValue([[], 0]);
      notificationRepository.createQueryBuilder.mockReturnValue(mockQueryBuilder as any);
      notificationRepository.count.mockResolvedValue(0);

      const query: QueryNotificationsDto = { page: 3, limit: 10 };
      await service.listNotifications(mockUserId, query);

      expect(mockQueryBuilder.skip).toHaveBeenCalledWith(20);
      expect(mockQueryBuilder.take).toHaveBeenCalledWith(10);
    });

    it('should limit max page size to 100', async () => {
      const mockQueryBuilder = createMockQueryBuilder();
      mockQueryBuilder.getManyAndCount.mockResolvedValue([[], 0]);
      notificationRepository.createQueryBuilder.mockReturnValue(mockQueryBuilder as any);
      notificationRepository.count.mockResolvedValue(0);

      const query: QueryNotificationsDto = { limit: 200 };
      await service.listNotifications(mockUserId, query);

      expect(mockQueryBuilder.take).toHaveBeenCalledWith(100);
    });
  });

  describe('getUnreadCount', () => {
    it('should return unread notification count', async () => {
      notificationRepository.count.mockResolvedValue(5);

      const result = await service.getUnreadCount(mockUserId);

      expect(result).toBe(5);
      expect(notificationRepository.count).toHaveBeenCalledWith({
        where: {
          userId: mockUserId,
          isRead: false,
        },
      });
    });

    it('should return 0 when no unread notifications', async () => {
      notificationRepository.count.mockResolvedValue(0);

      const result = await service.getUnreadCount(mockUserId);

      expect(result).toBe(0);
    });
  });

  describe('markAsRead', () => {
    it('should mark all unread notifications as read', async () => {
      const mockQueryBuilder = createMockQueryBuilder();
      mockQueryBuilder.execute.mockResolvedValue({ affected: 3 });
      notificationRepository.createQueryBuilder.mockReturnValue(mockQueryBuilder as any);

      const result = await service.markAsRead(mockUserId);

      expect(result).toBe(3);
      expect(mockQueryBuilder.update).toHaveBeenCalledWith(Notification);
      expect(mockQueryBuilder.set).toHaveBeenCalledWith({
        isRead: true,
        readAt: expect.any(Date),
      });
      expect(mockQueryBuilder.where).toHaveBeenCalledWith('userId = :userId', {
        userId: mockUserId,
      });
      expect(mockQueryBuilder.andWhere).toHaveBeenCalledWith('isRead = :isRead', { isRead: false });
    });

    it('should mark specific notifications as read', async () => {
      const mockQueryBuilder = createMockQueryBuilder();
      const ids = ['notif-1', 'notif-2', 'notif-3'];
      mockQueryBuilder.execute.mockResolvedValue({ affected: 3 });
      notificationRepository.createQueryBuilder.mockReturnValue(mockQueryBuilder as any);

      const result = await service.markAsRead(mockUserId, ids);

      expect(result).toBe(3);
      expect(mockQueryBuilder.andWhere).toHaveBeenCalledWith('id IN (:...ids)', { ids });
    });

    it('should return 0 when no notifications affected', async () => {
      const mockQueryBuilder = createMockQueryBuilder();
      mockQueryBuilder.execute.mockResolvedValue({ affected: 0 });
      notificationRepository.createQueryBuilder.mockReturnValue(mockQueryBuilder as any);

      const result = await service.markAsRead(mockUserId);

      expect(result).toBe(0);
    });

    it('should handle undefined affected count', async () => {
      const mockQueryBuilder = createMockQueryBuilder();
      mockQueryBuilder.execute.mockResolvedValue({});
      notificationRepository.createQueryBuilder.mockReturnValue(mockQueryBuilder as any);

      const result = await service.markAsRead(mockUserId);

      expect(result).toBe(0);
    });
  });

  describe('markOneAsRead', () => {
    it('should mark a single notification as read', async () => {
      const unreadNotification = { ...mockNotification, isRead: false };
      notificationRepository.findOne.mockResolvedValue(unreadNotification);
      notificationRepository.save.mockResolvedValue({
        ...unreadNotification,
        isRead: true,
        readAt: new Date(),
      });

      const result = await service.markOneAsRead(mockNotificationId, mockUserId);

      expect(result).toBeDefined();
      expect(result.id).toBe(mockNotificationId);
      expect(notificationRepository.save).toHaveBeenCalledWith(
        expect.objectContaining({
          isRead: true,
          readAt: expect.any(Date),
        }),
      );
    });

    it('should not update if already read', async () => {
      const readNotification = {
        ...mockNotification,
        isRead: true,
        readAt: new Date(),
      };
      notificationRepository.findOne.mockResolvedValue(readNotification);

      const result = await service.markOneAsRead(mockNotificationId, mockUserId);

      expect(result).toBeDefined();
      expect(notificationRepository.save).not.toHaveBeenCalled();
    });

    it('should throw NotFoundException when notification not found', async () => {
      notificationRepository.findOne.mockResolvedValue(null);

      await expect(service.markOneAsRead(mockNotificationId, mockUserId)).rejects.toThrow(
        NotFoundException,
      );
    });

    it('should throw NotFoundException when notification belongs to different user', async () => {
      notificationRepository.findOne.mockResolvedValue(null);

      await expect(service.markOneAsRead(mockNotificationId, 'other-user')).rejects.toThrow(
        NotFoundException,
      );
    });
  });

  describe('deleteOldNotifications', () => {
    it('should delete read notifications older than specified days', async () => {
      notificationRepository.delete.mockResolvedValue({ affected: 10 } as any);

      const result = await service.deleteOldNotifications(30);

      expect(result).toBe(10);
      expect(notificationRepository.delete).toHaveBeenCalledWith({
        createdAt: expect.any(Object),
        isRead: true,
      });
    });

    it('should use default 30 days if not specified', async () => {
      notificationRepository.delete.mockResolvedValue({ affected: 5 } as any);

      const result = await service.deleteOldNotifications();

      expect(result).toBe(5);
    });

    it('should return 0 when no notifications deleted', async () => {
      notificationRepository.delete.mockResolvedValue({ affected: 0 } as any);

      const result = await service.deleteOldNotifications(60);

      expect(result).toBe(0);
    });

    it('should handle undefined affected count', async () => {
      notificationRepository.delete.mockResolvedValue({} as any);

      const result = await service.deleteOldNotifications();

      expect(result).toBe(0);
    });
  });

  describe('deleteExpiredNotifications', () => {
    it('should delete notifications past their expiry date', async () => {
      notificationRepository.delete.mockResolvedValue({ affected: 7 } as any);

      const result = await service.deleteExpiredNotifications();

      expect(result).toBe(7);
      expect(notificationRepository.delete).toHaveBeenCalledWith({
        expiresAt: expect.any(Object),
      });
    });

    it('should return 0 when no expired notifications', async () => {
      notificationRepository.delete.mockResolvedValue({ affected: 0 } as any);

      const result = await service.deleteExpiredNotifications();

      expect(result).toBe(0);
    });

    it('should handle undefined affected count', async () => {
      notificationRepository.delete.mockResolvedValue({} as any);

      const result = await service.deleteExpiredNotifications();

      expect(result).toBe(0);
    });
  });
});
