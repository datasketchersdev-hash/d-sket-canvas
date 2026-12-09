import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  CreateDateColumn,
  ManyToOne,
  JoinColumn,
  Index,
} from 'typeorm';
import { MeetingSession } from './meeting-session.entity';

/**
 * MeetingTranscript entity
 *
 * Stores individual transcript segments produced by STT
 * for a given MeetingSession.
 */
@Entity('meeting_transcripts')
@Index(['sessionId'])
@Index(['speakerId'])
export class MeetingTranscript {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ type: 'uuid' })
  sessionId: string;

  @Column({ type: 'varchar', length: 255, nullable: true })
  speakerId: string | null;

  @Column({ type: 'varchar', length: 100, nullable: true })
  speakerName: string | null;

  @Column({ type: 'varchar', length: 20, nullable: true })
  speakerColor: string | null;

  @Column({ type: 'text' })
  text: string;

  @Column({ type: 'bigint' })
  startMs: number;

  @Column({ type: 'bigint' })
  endMs: number;

  @Column({ type: 'float', default: 0 })
  confidence: number;

  @Column({ type: 'boolean', default: false })
  isStructured: boolean;

  /** Full-text search vector — auto-populated by DB trigger, never set in app code */
  @Column({ type: 'tsvector', select: false, insert: false, update: false, nullable: true })
  searchVector: string | null;

  @CreateDateColumn({ type: 'timestamp with time zone' })
  createdAt: Date;

  // Relations
  @ManyToOne(() => MeetingSession, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'sessionId' })
  session: MeetingSession;
}
