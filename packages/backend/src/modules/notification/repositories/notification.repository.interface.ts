import { Notification, NotificationType } from '../../../entities/notification.entity';
import { IBaseRepository } from '../../../common/database';

export interface NotificationFilterOptions {
  type?: NotificationType;
  isRead?: boolean;
  skip: number;
  limit: number;
}

export interface INotificationRepository extends IBaseRepository<Notification> {
  /**
   * Filtered + paginated notification list for a user.
   * Returns [items, total] for offset pagination.
   */
  findWithFilters(userId: string, options: NotificationFilterOptions): Promise<[Notification[], number]>;

  /**
   * Atomic bulk mark-as-read.
   * If ids is provided, only marks those IDs; otherwise marks all unread for the user.
   * Returns the number of rows affected.
   */
  markAsRead(userId: string, ids?: string[]): Promise<number>;

  /**
   * Atomic single-notification mark-as-read (WHERE isRead=false guard).
   */
  markOneAsReadAtomic(id: string, userId: string, readAt: Date): Promise<void>;
}
