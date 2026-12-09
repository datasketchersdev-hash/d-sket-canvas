import {
  Check, Column, CreateDateColumn, Entity, Generated, Index, JoinColumn, ManyToOne, PrimaryColumn,
} from 'typeorm';
import { MeetingSession } from './meeting-session.entity';

export interface MeetingAudioMetadata {
  microphoneOwnerName?: string | undefined;
  recordingSpeaker?: string | undefined;
  sourceId?: string | undefined;
  chunkSeq?: number | undefined;
  clientCapturedAt?: number | undefined;
  clientDurationMs?: number | undefined;
  mimeType?: string | undefined;
  providerHint?: string | undefined;
  chunkHash?: string | undefined;
  retransmit?: boolean | undefined;
}

export interface MeetingAudioOutcome {
  turns?: Array<{
    text: string; startMs: number; endMs: number; speakerId: string | null; speakerName: string | null;
    confidence?: number | undefined;
  }>;
  transcriptText: string;
  startMs: number;
  endMs: number;
  durationMs: number;
  confidence?: number | undefined;
  provider: string;
}

export type MeetingAudioStatus = 'queued' | 'processing' | 'done' | 'failed';

@Entity('meeting_audio_jobs')
@Check('CHK_meeting_audio_jobs_status', `"status" IN ('queued', 'processing', 'done', 'failed')`)
@Index('UQ_meeting_audio_jobs_source_seq', ['sessionId', 'userId', 'sourceId', 'chunkSeq'], { unique: true })
@Index('IDX_meeting_audio_jobs_room_pending', ['sessionId', 'queueOrder'], { where: `"status" IN ('queued', 'processing')` })
@Index('IDX_meeting_audio_jobs_status_due', ['status', 'nextAttemptAt', 'queueOrder'], { where: `"status" <> 'done'` })
export class MeetingAudioJob {
  @PrimaryColumn('uuid')
  id!: string;

  @Column('uuid')
  sessionId!: string;

  @ManyToOne(() => MeetingSession, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'sessionId', foreignKeyConstraintName: 'FK_meeting_audio_jobs_session' })
  session!: MeetingSession;

  @Column('uuid')
  userId!: string;

  @Column('varchar', { length: 128, default: '' })
  sourceId!: string;

  @Column('bigint', { nullable: true })
  chunkSeq!: string | null;

  @Column('bigint')
  @Generated('increment')
  queueOrder!: string;

  @Column('varchar', { length: 35 })
  language!: string;

  @Column('jsonb')
  meta!: MeetingAudioMetadata;

  @Column('bytea', { nullable: true })
  audioBuffer!: Buffer | null;

  @Column('int')
  audioBytes!: number;

  @Column('varchar', { length: 12 })
  status!: MeetingAudioStatus;

  @Column('int', { default: 0 })
  attempts!: number;

  @Column('timestamptz')
  nextAttemptAt!: Date;

  @Column('uuid', { nullable: true })
  leaseToken!: string | null;

  @Column('timestamptz', { nullable: true })
  leaseUntil!: Date | null;

  @Column('jsonb', { nullable: true })
  outcome!: MeetingAudioOutcome | null;

  @Column('text', { nullable: true })
  lastError!: string | null;

  @CreateDateColumn({ type: 'timestamptz' })
  createdAt!: Date;
}
