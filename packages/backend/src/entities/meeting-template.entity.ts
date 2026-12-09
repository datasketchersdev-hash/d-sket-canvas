/**
 * MeetingTemplate Entity (#105)
 *
 * Stores recurring meeting templates with initial node layout
 * and carryover configuration for open issues.
 */

import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  CreateDateColumn,
  UpdateDateColumn,
  ManyToOne,
  JoinColumn,
  Index,
} from 'typeorm';
import { User } from './user.entity';
import { Canvas } from './canvas.entity';

@Entity('meeting_templates')
@Index(['ownerId'])
@Index(['canvasId'])
export class MeetingTemplate {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column()
  ownerId: string;

  @ManyToOne(() => User, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'owner_id' })
  owner: User;

  @Column()
  canvasId: string;

  @ManyToOne(() => Canvas, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'canvas_id' })
  canvas: Canvas;

  /** Template name (e.g., "주간 스프린트 미팅") */
  @Column({ length: 255 })
  name: string;

  /** Description / agenda outline */
  @Column({ type: 'text', nullable: true })
  description: string | null;

  /** Initial node layout snapshot (nodes + edges JSON) */
  @Column({ type: 'jsonb', default: '{"nodes":[],"edges":[]}' })
  layout: {
    nodes: Array<Record<string, unknown>>;
    edges: Array<Record<string, unknown>>;
  };

  /** Meeting options preset */
  @Column({ type: 'jsonb', default: '{}' })
  options: {
    language?: string;
    transcriptEnabled?: boolean;
    summaryEnabled?: boolean;
    mindmapMode?: boolean;
    diarizationEnabled?: boolean;
  };

  /** Recurrence pattern */
  @Column({ type: 'varchar', length: 50, default: 'none' })
  recurrence: 'none' | 'daily' | 'weekly' | 'biweekly' | 'monthly';

  /** Auto-carry open issues from previous meeting's summary */
  @Column({ default: true })
  carryOpenIssues: boolean;

  /** Last session ID that used this template */
  @Column({ type: 'uuid', nullable: true })
  lastSessionId: string | null;

  @Column({ default: true })
  isActive: boolean;

  @CreateDateColumn()
  createdAt: Date;

  @UpdateDateColumn()
  updatedAt: Date;
}
