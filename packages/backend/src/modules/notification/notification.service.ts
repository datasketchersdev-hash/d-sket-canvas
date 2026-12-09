import { Injectable, Inject, Logger, NotFoundException } from '@nestjs/common';
import { LessThan } from 'typeorm';
import {
  Notification,
  NotificationType,
  NotificationPriority,
  NotificationData,
} from '../../entities/notification.entity';
import { QueryNotificationsDto, NotificationResponseDto, NotificationListResponseDto } from './dto';
import { PaginationHelper } from '../../common/pagination';
import { INotificationRepository, NOTIFICATION_REPOSITORY } from './repositories';

/**
 * NotificationService handles notification creation and management
 */
@Injectable()
export class NotificationService {
  private readonly logger = new Logger(NotificationService.name);

  constructor(
    @Inject(NOTIFICATION_REPOSITORY)
    private readonly notificationRepository: INotificationRepository,
  ) {}

  /**
   * Create a notification
   */
  async createNotification(
    userId: string,
    type: NotificationType,
    title: string,
    data: NotificationData = {},
    options: {
      message?: string;
      priority?: NotificationPriority;
      expiresAt?: Date;
    } = {},
  ): Promise<Notification> {
    const saved = await this.notificationRepository.create({
      userId,
      type,
      title,
      message: options.message || null,
      data,
      priority: options.priority || NotificationPriority.NORMAL,
      expiresAt: options.expiresAt || null,
    });

    this.logger.log(`Notification created: ${saved.id} for user ${userId}`);
    return saved;
  }

  /**
   * Create a comment reply notification
   */
  async notifyCommentReply(
    userId: string,
    actorName: string,
    actorId: string,
    commentId: string,
    parentCommentId: string,
    canvasId: string,
    canvasName: string,
    commentPreview: string,
  ): Promise<Notification> {
    return this.createNotification(
      userId,
      NotificationType.COMMENT_REPLY,
      `${actorName} replied to your comment`,
      {
        actorId,
        actorName,
        commentId,
        parentCommentId,
        canvasId,
        canvasName,
        commentContent: commentPreview.substring(0, 100),
        link: `/canvas/${canvasId}?comment=${commentId}`,
      },
      { message: commentPreview.substring(0, 200) },
    );
  }

  /**
   * Create a mention notification
   */
  async notifyMention(
    userId: string,
    actorName: string,
    actorId: string,
    commentId: string,
    canvasId: string,
    canvasName: string,
    commentPreview: string,
  ): Promise<Notification> {
    return this.createNotification(
      userId,
      NotificationType.COMMENT_MENTION,
      `${actorName} mentioned you in a comment`,
      {
        actorId,
        actorName,
        commentId,
        canvasId,
        canvasName,
        commentContent: commentPreview.substring(0, 100),
        link: `/canvas/${canvasId}?comment=${commentId}`,
      },
      {
        message: commentPreview.substring(0, 200),
        priority: NotificationPriority.HIGH,
      },
    );
  }

  /**
   * Create a reaction notification
   */
  async notifyReaction(
    userId: string,
    actorName: string,
    actorId: string,
    emoji: string,
    commentId: string,
    canvasId: string,
    canvasName: string,
  ): Promise<Notification> {
    return this.createNotification(
      userId,
      NotificationType.COMMENT_REACTION,
      `${actorName} reacted ${emoji} to your comment`,
      {
        actorId,
        actorName,
        emoji,
        commentId,
        canvasId,
        canvasName,
        link: `/canvas/${canvasId}?comment=${commentId}`,
      },
      { priority: NotificationPriority.LOW },
    );
  }

  /**
   * Create a canvas shared notification
   */
  async notifyCanvasShared(
    userId: string,
    actorName: string,
    actorId: string,
    canvasId: string,
    canvasName: string,
    role: string,
  ): Promise<Notification> {
    return this.createNotification(
      userId,
      NotificationType.CANVAS_SHARED,
      `${actorName} shared "${canvasName}" with you`,
      {
        actorId,
        actorName,
        canvasId,
        canvasName,
        role,
        link: `/canvas/${canvasId}`,
      },
      { priority: NotificationPriority.HIGH },
    );
  }

  /**
   * List notifications for a user
   */
  async listNotifications(
    userId: string,
    query: QueryNotificationsDto,
  ): Promise<NotificationListResponseDto> {
    const {
      page,
      limit,
      offset: skip,
    } = PaginationHelper.normalizeParams({
      page: query.page,
      limit: Math.min(query.limit || 20, 100),
    });

    const [items, total] = await this.notificationRepository.findWithFilters(userId, {
      type: query.type,
      isRead: query.isRead,
      skip,
      limit,
    });

    const unreadCount = await this.notificationRepository.count({
      userId,
      isRead: false,
    });

    return {
      items: items.map(n => this.toResponseDto(n)),
      unreadCount,
      ...PaginationHelper.buildOffsetMeta(total, page, limit),
    };
  }

  /**
   * Get unread notification count
   */
  async getUnreadCount(userId: string): Promise<number> {
    return this.notificationRepository.count({
      userId,
      isRead: false,
    });
  }

  /**
   * Mark notifications as read
   */
  async markAsRead(userId: string, ids?: string[]): Promise<number> {
    const affected = await this.notificationRepository.markAsRead(userId, ids);

    if (affected > 0) {
      this.logger.log(`Marked ${affected} notifications as read for user ${userId}`);
    }

    return affected;
  }

  /**
   * Mark a single notification as read
   * Uses atomic update with WHERE isRead=false to prevent race conditions.
   */
  async markOneAsRead(id: string, userId: string): Promise<NotificationResponseDto> {
    const notification = await this.notificationRepository.findOneBy({ id, userId });

    if (!notification) {
      throw new NotFoundException('Notification not found');
    }

    if (!notification.isRead) {
      const readAt = new Date();
      await this.notificationRepository.markOneAsReadAtomic(id, userId, readAt);

      notification.isRead = true;
      notification.readAt = readAt;
    }

    return this.toResponseDto(notification);
  }

  /**
   * Delete old notifications
   */
  async deleteOldNotifications(daysOld = 30): Promise<number> {
    const cutoffDate = new Date();
    cutoffDate.setDate(cutoffDate.getDate() - daysOld);

    const deleted = await this.notificationRepository.deleteBy({
      createdAt: LessThan(cutoffDate),
      isRead: true,
    });

    if (deleted > 0) {
      this.logger.log(`Deleted ${deleted} old notifications`);
    }

    return deleted;
  }

  /**
   * Delete expired notifications
   */
  async deleteExpiredNotifications(): Promise<number> {
    const deleted = await this.notificationRepository.deleteBy({
      expiresAt: LessThan(new Date()),
    });

    if (deleted > 0) {
      this.logger.log(`Deleted ${deleted} expired notifications`);
    }

    return deleted;
  }

  /**
   * Convert entity to response DTO
   */
  private toResponseDto(notification: Notification): NotificationResponseDto {
    return {
      id: notification.id,
      type: notification.type,
      title: notification.title,
      message: notification.message || undefined,
      data: notification.data,
      priority: notification.priority,
      isRead: notification.isRead,
      readAt: notification.readAt || undefined,
      createdAt: notification.createdAt,
    };
  }
}
