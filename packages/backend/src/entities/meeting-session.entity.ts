import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  CreateDateColumn,
  UpdateDateColumn,
  ManyToOne,
  OneToMany,
  JoinColumn,
  Index,
} from 'typeorm';
import { User } from './user.entity';
import { Canvas, CanvasNode, CanvasEdge } from './canvas.entity';
import { MeetingTranscript } from './meeting-transcript.entity';

/**
 * Meeting session status enum
 */
export enum MeetingStatus {
  WAITING = 'waiting',
  ACTIVE = 'active',
  PAUSED = 'paused',
  ENDED = 'ended',
}

/**
 * Meeting session options
 */
export interface MeetingOptions {
  transcriptEnabled: boolean;
  summaryEnabled: boolean;
  mindmapMode?: boolean;
  agendaMode?: boolean;
}

export interface MeetingAgenda {
  transcriptHash: string;
  generatedAt: string;
  revision?: number;
  canvasVersion?: number;
  processedTranscriptIds?: string[];
  activeTopicIds?: string[];
  topics: Array<{
    id?: string;
    label: string;
    refs: string[];
    details: Array<{ id?: string; label: string; relation: string; direction: 'in' | 'out'; refs: string[] }>;
    check?: { label: string; refs: string[] };
    insight?: { implication: string; rationale: string; question: string; refs: string[] };
  }>;
}

/**
 * MeetingSession entity
 *
 * Represents a meeting session associated with a canvas.
 * Tracks lifecycle (waiting → active → paused/ended),
 * duration, credits consumed, and STT/summary options.
 */
@Entity('meeting_sessions')
@Index(['canvasId'])
@Index(['hostUserId'])
@Index(['status'])
@Index(['canvasId', 'status'])
@Index('IDX_meeting_sessions_closing_lease', ['closingLeaseUntil', 'id'], { where: '"closingToken" IS NOT NULL' })
export class MeetingSession {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ type: 'uuid' })
  canvasId: string;

  @Column({ type: 'uuid' })
  hostUserId: string;

  @Column({ type: 'varchar', length: 255 })
  title: string;

  @Column({
    type: 'enum',
    enum: MeetingStatus,
    default: MeetingStatus.WAITING,
  })
  status: MeetingStatus;

  @Column({ type: 'uuid', nullable: true, select: false })
  closingToken: string | null;

  @Column({ type: 'timestamp with time zone', nullable: true, select: false })
  closingLeaseUntil: Date | null;

  @Column({ type: 'varchar', length: 10, default: 'ko' })
  language: string;

  @Column({
    type: 'jsonb',
    default: { transcriptEnabled: true, summaryEnabled: true },
  })
  options: MeetingOptions;

  @Column({ type: 'timestamp with time zone', nullable: true })
  startedAt: Date | null;

  @Column({ type: 'timestamp with time zone', nullable: true })
  endedAt: Date | null;

  @Column({ type: 'int', default: 0 })
  totalDurationSeconds: number;

  @Column({ type: 'int', default: 0 })
  creditsUsed: number;

  /**
   * AI-generated session summary, populated when endSession is called with
   * options.summaryEnabled = true.
   */
  @Column({ type: 'jsonb', nullable: true })
  summary: {
    decisions: string[];
    nextActions: string[];
    openIssues: string[];
  } | null;

  /**
   * Object key of the uploaded recording file in MinIO/S3.
   * Stored as the storage key (e.g. "meeting-recordings/{sessionId}.webm"),
   * not as a full URL — use StorageService.getSignedUrl() to generate
   * a time-limited presigned URL for download.
   */
  @Column({ type: 'varchar', length: 512, nullable: true })
  recordingUrl: string | null;

  /**
   * Diagram snapshot captured when the meeting ended.
   * Stores the canvas nodes/edges at that point in time.
   */
  @Column({ type: 'jsonb', nullable: true })
  diagramSnapshot: { nodes: CanvasNode[]; edges: CanvasEdge[] } | null;

  @Column({ type: 'jsonb', nullable: true, select: false })
  agendaDiagram: MeetingAgenda | null;

  @CreateDateColumn({ type: 'timestamp with time zone' })
  createdAt: Date;

  @UpdateDateColumn({ type: 'timestamp with time zone' })
  updatedAt: Date;

  // Relations
  @ManyToOne(() => User, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'hostUserId' })
  host: User;

  @ManyToOne(() => Canvas, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'canvasId' })
  canvas: Canvas;

  @OneToMany(() => MeetingTranscript, t => t.session)
  transcripts: MeetingTranscript[];
}
