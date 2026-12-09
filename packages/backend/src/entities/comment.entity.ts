import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  CreateDateColumn,
  UpdateDateColumn,
  DeleteDateColumn,
  ManyToOne,
  OneToMany,
  JoinColumn,
  Index,
} from 'typeorm';
import { User } from './user.entity';
import { Canvas } from './canvas.entity';

/**
 * Comment status enum
 */
export enum CommentStatus {
  ACTIVE = 'active',
  RESOLVED = 'resolved',
  DELETED = 'deleted',
}

/**
 * Comment target type - where the comment is attached
 */
export enum CommentTargetType {
  CANVAS = 'canvas',
  NODE = 'node',
  EDGE = 'edge',
}

/**
 * Comment entity for discussions on canvas elements
 * Supports threading, mentions, and reactions
 */
@Entity('comments')
@Index(['canvasId', 'createdAt'])
@Index(['canvasId', 'status'])
@Index(['authorId'])
@Index(['parentId'])
@Index(['targetType', 'targetId'])
@Index(['nodeId'])
@Index('idx_comments_resolved_by_id', ['resolvedById'])
export class Comment {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  /**
   * Comment content (supports markdown)
   */
  @Column({ type: 'text' })
  content: string;

  /**
   * Canvas this comment belongs to
   */
  @Column({ type: 'uuid' })
  canvasId: string;

  /**
   * Author of the comment
   */
  @Column({ type: 'uuid' })
  authorId: string;

  /**
   * Parent comment ID for threading
   */
  @Column({ type: 'uuid', nullable: true })
  parentId: string | null;

  /**
   * Target type (canvas, node, or edge)
   */
  @Column({
    type: 'enum',
    enum: CommentTargetType,
    default: CommentTargetType.CANVAS,
  })
  targetType: CommentTargetType;

  /**
   * Target element ID (node ID or edge ID, null for canvas-level comments)
   */
  @Column({ type: 'varchar', length: 255, nullable: true })
  targetId: string | null;

  /**
   * Node ID for quick filtering (denormalized for performance)
   */
  @Column({ type: 'varchar', length: 255, nullable: true })
  nodeId: string | null;

  /**
   * Position on canvas for positioned comments
   */
  @Column({ type: 'jsonb', nullable: true })
  position: { x: number; y: number } | null;

  /**
   * Comment status
   */
  @Column({
    type: 'enum',
    enum: CommentStatus,
    default: CommentStatus.ACTIVE,
  })
  status: CommentStatus;

  /**
   * User who resolved the comment (if resolved)
   */
  @Column({ type: 'uuid', nullable: true })
  resolvedById: string | null;

  /**
   * When the comment was resolved
   */
  @Column({ type: 'timestamp with time zone', nullable: true })
  resolvedAt: Date | null;

  /**
   * Whether the comment has been edited
   */
  @Column({ type: 'boolean', default: false })
  isEdited: boolean;

  /**
   * Number of replies (denormalized for performance)
   */
  @Column({ type: 'int', default: 0 })
  replyCount: number;

  /**
   * Number of reactions (denormalized for performance)
   */
  @Column({ type: 'int', default: 0 })
  reactionCount: number;

  @CreateDateColumn({ type: 'timestamp with time zone' })
  createdAt: Date;

  @UpdateDateColumn({ type: 'timestamp with time zone' })
  updatedAt: Date;

  @DeleteDateColumn({ type: 'timestamp with time zone', nullable: true })
  deletedAt: Date | null;

  // Relations
  @ManyToOne(() => Canvas, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'canvasId' })
  canvas: Canvas;

  @ManyToOne(() => User, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'authorId' })
  author: User;

  @ManyToOne(() => Comment, comment => comment.replies, {
    onDelete: 'CASCADE',
    nullable: true,
  })
  @JoinColumn({ name: 'parentId' })
  parent: Comment | null;

  @OneToMany(() => Comment, comment => comment.parent)
  replies: Comment[];

  @ManyToOne(() => User, { nullable: true })
  @JoinColumn({ name: 'resolvedById' })
  resolvedBy: User | null;

  @OneToMany('Reaction', 'comment')
  reactions: import('./reaction.entity').Reaction[];

  @OneToMany('Mention', 'comment')
  mentions: import('./mention.entity').Mention[];
}
