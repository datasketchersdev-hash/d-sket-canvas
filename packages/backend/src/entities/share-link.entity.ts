import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  CreateDateColumn,
  ManyToOne,
  JoinColumn,
  Index,
} from 'typeorm';
import { Canvas } from './canvas.entity';
import { User } from './user.entity';

/**
 * Share link role enum
 */
export enum ShareLinkRole {
  EDITOR = 'editor',
  COMMENTER = 'commenter',
  VIEWER = 'viewer',
}

/**
 * ShareLink entity representing public or password-protected share links for canvases
 */
@Entity('share_links')
@Index(['token'], { unique: true })
@Index(['canvasId'])
@Index(['isActive'])
@Index(['canvasId', 'isActive'])
@Index('idx_share_links_created_by', ['createdBy'])
export class ShareLink {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ type: 'uuid' })
  canvasId: string;

  @Column({ type: 'varchar', length: 100 })
  token: string;

  @Column({
    type: 'enum',
    enum: ShareLinkRole,
    default: ShareLinkRole.VIEWER,
  })
  role: ShareLinkRole;

  @Column({ type: 'varchar', length: 255, nullable: true })
  passwordHash: string | null;

  @Column({ type: 'timestamp with time zone', nullable: true })
  expiresAt: Date | null;

  @Column({ type: 'int', nullable: true })
  maxUses: number | null;

  @Column({ type: 'int', default: 0 })
  useCount: number;

  @Column({ type: 'boolean', default: true })
  isActive: boolean;

  @Column({ type: 'uuid' })
  createdBy: string;

  @CreateDateColumn({ type: 'timestamp with time zone' })
  createdAt: Date;

  // Relations
  @ManyToOne(() => Canvas, canvas => canvas.shareLinks, {
    onDelete: 'CASCADE',
  })
  @JoinColumn({ name: 'canvasId' })
  canvas: Canvas;

  @ManyToOne(() => User, {
    onDelete: 'CASCADE',
  })
  @JoinColumn({ name: 'createdBy' })
  creator: User;
}
