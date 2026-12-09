import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Notification } from '../../../entities/notification.entity';
import { TypeOrmBaseRepository } from '../../../common/database';
import { INotificationRepository, NotificationFilterOptions } from './notification.repository.interface';

@Injectable()
export class TypeOrmNotificationRepository
  extends TypeOrmBaseRepository<Notification>
  implements INotificationRepository
{
  constructor(
    @InjectRepository(Notification)
    repo: Repository<Notification>,
  ) {
    super(repo);
  }

  async findWithFilters(
    userId: string,
    options: NotificationFilterOptions,
  ): Promise<[Notification[], number]> {
    const qb = this.repo
      .createQueryBuilder('notification')
      .where('notification.userId = :userId', { userId })
      .andWhere('(notification.expiresAt IS NULL OR notification.expiresAt > :now)', {
        now: new Date(),
      });

    if (options.type) {
      qb.andWhere('notification.type = :type', { type: options.type });
    }
    if (options.isRead !== undefined) {
      qb.andWhere('notification.isRead = :isRead', { isRead: options.isRead });
    }

    qb.orderBy('notification.createdAt', 'DESC').skip(options.skip).take(options.limit);

    return qb.getManyAndCount();
  }

  async markAsRead(userId: string, ids?: string[]): Promise<number> {
    const qb = this.repo
      .createQueryBuilder()
      .update(Notification)
      .set({ isRead: true, readAt: new Date() })
      .where('userId = :userId', { userId })
      .andWhere('isRead = :isRead', { isRead: false });

    if (ids && ids.length > 0) {
      qb.andWhere('id IN (:...ids)', { ids });
    }

    const result = await qb.execute();
    return result.affected ?? 0;
  }

  async markOneAsReadAtomic(id: string, userId: string, readAt: Date): Promise<void> {
    await this.repo
      .createQueryBuilder()
      .update(Notification)
      .set({ isRead: true, readAt })
      .where('id = :id AND userId = :userId AND isRead = :isRead', {
        id,
        userId,
        isRead: false,
      })
      .execute();
  }
}
