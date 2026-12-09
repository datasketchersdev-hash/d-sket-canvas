import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  CreateDateColumn,
  ManyToOne,
  JoinColumn,
  Index,
} from 'typeorm';
import { User } from './user.entity';

/**
 * Notification type enum
 */
export enum NotificationType {
  // Comment notifications
  COMMENT_REPLY = 'comment_reply',
  COMMENT_MENTION = 'comment_mention',
  COMMENT_REACTION = 'comment_reaction',
  COMMENT_RESOLVED = 'comment_resolved',

  // Canvas notifications
  CANVAS_SHARED = 'canvas_shared',
  CANVAS_COMMENT = 'canvas_comment',

  // Team/Workspace notifications
  TEAM_INVITE = 'team_invite',
  WORKSPACE_INVITE = 'workspace_invite',

  // System notifications
  SYSTEM = 'system',
}

/**
 * Notification priority
 */
export enum NotificationPriority {
  LOW = 'low',
  NORMAL = 'normal',
  HIGH = 'high',
}

/**
 * Notification data interface
 */
export interface NotificationData {
  // Comment related
  commentId?: string;
  commentContent?: string;
  parentCommentId?: string;

  // Canvas related
  canvasId?: string;
  canvasName?: string;
  nodeId?: string;

  // User related
  actorId?: string;
  actorName?: string;
  actorAvatar?: string;

  // Reaction related
  emoji?: string;

  // Link
  link?: string;

  // Additional context
  [key: string]: unknown;
}

/**
 * Notification entity for user notifications
 */
@Entity('notifications')
@Index(['userId', 'createdAt'])
@Index(['userId', 'isRead'])
@Index(['userId', 'type'])
@Index(['createdAt'])
export class Notification {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  /**
   * User receiving the notification
   */
  @Column({ type: 'uuid' })
  userId: string;

  /**
   * Notification type
   */
  @Column({
    type: 'enum',
    enum: NotificationType,
  })
  type: NotificationType;

  /**
   * Notification title
   */
  @Column({ type: 'varchar', length: 255 })
  title: string;

  /**
   * Notification message/body
   */
  @Column({ type: 'text', nullable: true })
  message: string | null;

  /**
   * Additional notification data (JSONB)
   */
  @Column({ type: 'jsonb', default: {} })
  data: NotificationData;

  /**
   * Notification priority
   */
  @Column({
    type: 'enum',
    enum: NotificationPriority,
    default: NotificationPriority.NORMAL,
  })
  priority: NotificationPriority;

  /**
   * Whether the notification has been read
   */
  @Column({ type: 'boolean', default: false })
  isRead: boolean;

  /**
   * When the notification was read
   */
  @Column({ type: 'timestamp with time zone', nullable: true })
  readAt: Date | null;

  /**
   * Whether email notification was sent
   */
  @Column({ type: 'boolean', default: false })
  emailSent: boolean;

  /**
   * When email was sent
   */
  @Column({ type: 'timestamp with time zone', nullable: true })
  emailSentAt: Date | null;

  /**
   * Expiration time for notification
   */
  @Column({ type: 'timestamp with time zone', nullable: true })
  expiresAt: Date | null;

  @CreateDateColumn({ type: 'timestamp with time zone' })
  createdAt: Date;

  // Relations
  @ManyToOne(() => User, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'userId' })
  user: User;
}
