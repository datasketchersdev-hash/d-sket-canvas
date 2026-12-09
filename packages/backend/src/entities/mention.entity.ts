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
import { Comment } from './comment.entity';

/**
 * Mention entity for tracking @mentions in comments
 */
@Entity('mentions')
@Index(['commentId'])
@Index(['mentionedUserId'])
@Index(['mentionedUserId', 'createdAt'])
@Index('idx_mentions_mentioned_by_id', ['mentionedById'])
export class Mention {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  /**
   * Comment containing the mention
   */
  @Column({ type: 'uuid' })
  commentId: string;

  /**
   * User who was mentioned
   */
  @Column({ type: 'uuid' })
  mentionedUserId: string;

  /**
   * User who created the mention (comment author)
   */
  @Column({ type: 'uuid' })
  mentionedById: string;

  /**
   * Start position of mention in comment text
   */
  @Column({ type: 'int', nullable: true })
  startIndex: number | null;

  /**
   * End position of mention in comment text
   */
  @Column({ type: 'int', nullable: true })
  endIndex: number | null;

  @CreateDateColumn({ type: 'timestamp with time zone' })
  createdAt: Date;

  // Relations
  @ManyToOne(() => Comment, comment => comment.mentions, {
    onDelete: 'CASCADE',
  })
  @JoinColumn({ name: 'commentId' })
  comment: Comment;

  @ManyToOne(() => User, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'mentionedUserId' })
  mentionedUser: User;

  @ManyToOne(() => User, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'mentionedById' })
  mentionedBy: User;
}
