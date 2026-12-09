import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  CreateDateColumn,
  ManyToOne,
  JoinColumn,
  Index,
  Unique,
} from 'typeorm';
import { User } from './user.entity';
import { Comment } from './comment.entity';

/**
 * Common emoji reactions
 */
export enum ReactionEmoji {
  THUMBS_UP = '👍',
  THUMBS_DOWN = '👎',
  HEART = '❤️',
  LAUGH = '😄',
  HOORAY = '🎉',
  CONFUSED = '😕',
  EYES = '👀',
  ROCKET = '🚀',
  PLUS_ONE = '+1',
  MINUS_ONE = '-1',
}

/**
 * Reaction entity for emoji reactions on comments
 */
@Entity('reactions')
@Index(['commentId'])
@Index(['userId'])
@Index(['emoji'])
@Unique(['commentId', 'userId', 'emoji'])
export class Reaction {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  /**
   * Comment this reaction belongs to
   */
  @Column({ type: 'uuid' })
  commentId: string;

  /**
   * User who added the reaction
   */
  @Column({ type: 'uuid' })
  userId: string;

  /**
   * Emoji code (can be enum or custom emoji)
   */
  @Column({ type: 'varchar', length: 50 })
  emoji: string;

  @CreateDateColumn({ type: 'timestamp with time zone' })
  createdAt: Date;

  // Relations
  @ManyToOne(() => Comment, comment => comment.reactions, {
    onDelete: 'CASCADE',
  })
  @JoinColumn({ name: 'commentId' })
  comment: Comment;

  @ManyToOne(() => User, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'userId' })
  user: User;
}
