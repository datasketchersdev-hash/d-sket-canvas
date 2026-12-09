import { z } from 'zod';
import { createZodDto } from 'nestjs-zod';
import {
  NotificationType,
  NotificationPriority,
  NotificationData,
} from '../../../entities/notification.entity';

// ─── Schemas ─────────────────────────────────────────────────────────────────

export const QueryNotificationsSchema = z.object({
  type: z.nativeEnum(NotificationType).optional(),
  isRead: z
    .union([z.boolean(), z.string().transform(v => v === 'true')])
    .optional(),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
});

export const MarkAsReadSchema = z.object({
  ids: z.array(z.string().uuid()).optional(),
});

// ─── Input DTOs ───────────────────────────────────────────────────────────────

export class QueryNotificationsDto extends createZodDto(QueryNotificationsSchema) {}
export class MarkAsReadDto extends createZodDto(MarkAsReadSchema) {}

// ─── Response DTOs ────────────────────────────────────────────────────────────

export class NotificationResponseDto {
  id: string;
  type: NotificationType;
  title: string;
  message?: string | undefined;
  data: NotificationData;
  priority: NotificationPriority;
  isRead: boolean;
  readAt?: Date | undefined;
  createdAt: Date;
}

export class NotificationListResponseDto {
  items: NotificationResponseDto[];
  total: number;
  unreadCount: number;
  page: number;
  limit: number;
  totalPages: number;
}

export class UnreadCountResponseDto {
  count: number;
}
