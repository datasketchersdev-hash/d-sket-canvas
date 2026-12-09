import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { ConfigModule } from '@nestjs/config';
import { NotificationController } from './notification.controller';
import { NotificationService } from './notification.service';
import { Notification } from '../../entities/notification.entity';

// Repository abstraction (P0 Step 3)
import {
  TypeOrmNotificationRepository,
  NOTIFICATION_REPOSITORY,
} from './repositories';

/**
 * Notification Module
 *
 * This module handles all notification-related functionality including:
 * - Creating notifications for various events
 * - Listing and filtering notifications
 * - Marking notifications as read
 * - Cleaning up old/expired notifications
 *
 * @remarks
 * Notification types:
 * - Comment reply
 * - @mention
 * - Reaction
 * - Canvas shared
 * - Team/workspace invites
 * - System notifications
 */
@Module({
  imports: [ConfigModule, TypeOrmModule.forFeature([Notification])],
  controllers: [NotificationController],
  providers: [
    NotificationService,
    // Repository providers (P0 Step 3)
    TypeOrmNotificationRepository,
    { provide: NOTIFICATION_REPOSITORY, useExisting: TypeOrmNotificationRepository },
  ],
  exports: [NotificationService],
})
export class NotificationModule {}
