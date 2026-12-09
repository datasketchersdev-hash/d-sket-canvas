import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  ManyToOne,
  JoinColumn,
  Index,
  CreateDateColumn,
} from 'typeorm';
import { MeetingSession } from './meeting-session.entity';

/**
 * MeetingStructuringEvent
 *
 * Persists each AI structuring run result for a meeting session.
 * Allows FE to replay/restore structuring state on reconnect.
 *
 * #1046/#1053
 */
@Entity('meeting_structuring_events')
@Index(['sessionId'])
@Index(['sessionId', 'runIndex'])
export class MeetingStructuringEvent {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ type: 'uuid' })
  sessionId: string;

  /** 0-based index of this structuring run within the session */
  @Column({ type: 'int' })
  runIndex: number;

  /**
   * Full StructuringResult payload:
   * { additions, modifications, removals, detectedStrategy, reasoning? }
   */
  @Column({ type: 'jsonb' })
  result: Record<string, unknown>;

  @CreateDateColumn({ type: 'timestamp with time zone' })
  createdAt: Date;

  @ManyToOne(() => MeetingSession, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'sessionId' })
  session: MeetingSession;
}
