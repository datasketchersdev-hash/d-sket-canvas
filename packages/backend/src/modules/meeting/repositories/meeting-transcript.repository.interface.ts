import { DeepPartial } from 'typeorm';
import { MeetingTranscript } from '../../../entities/meeting-transcript.entity';
import { IBaseRepository } from '../../../common/database';

export interface TranscriptSearchOptions {
  canvasId?: string | undefined;
  page?: number | undefined;
  limit?: number | undefined;
}

export interface TranscriptSearchItem {
  id: string;
  sessionId: string;
  canvasId: string;
  speakerName: string | null;
  text: string;
  highlight: string;
  startMs: number;
  endMs: number;
  rank: number;
  createdAt: Date;
}

export interface TranscriptSearchPage {
  items: TranscriptSearchItem[];
  total: number;
  page: number;
  limit: number;
}

export interface IMeetingTranscriptRepository extends IBaseRepository<MeetingTranscript> {
  /** In-memory entity creation without saving (used with save()). */
  build(data: DeepPartial<MeetingTranscript>): MeetingTranscript;

  /** Persist an already-created or mutated entity. */
  save(entity: MeetingTranscript): Promise<MeetingTranscript>;

  /**
   * Full-text search across transcripts owned by a user (via session→canvas owner).
   * Uses PostgreSQL tsvector with 'simple' config for Korean support.
   */
  searchTranscripts(userId: string, tsQuery: string, options: TranscriptSearchOptions): Promise<TranscriptSearchPage>;
}
