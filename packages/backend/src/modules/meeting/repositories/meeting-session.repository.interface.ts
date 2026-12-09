import { DeepPartial } from 'typeorm';
import { MeetingSession, MeetingStatus } from '../../../entities/meeting-session.entity';
import { IBaseRepository } from '../../../common/database';

export interface MeetingHistoryItem {
  id: string;
  canvasId: string;
  title: string;
  status: MeetingStatus;
  hostUserId: string;
  hostName: string | null;
  language: string;
  totalDurationSeconds: number;
  transcriptCount: number;
  creditsUsed: number;
  hasDiagramSnapshot: boolean;
  agendaMode?: boolean;
  hasSummary: boolean;
  summary: { decisions: string[]; nextActions: string[]; openIssues: string[] } | null;
  startedAt: Date | null;
  endedAt: Date | null;
  createdAt: Date;
}

export interface MeetingHistoryPageOptions {
  page?: number | undefined;
  limit?: number | undefined;
  status?: MeetingStatus | undefined;
}

export interface MeetingHistoryPage {
  items: MeetingHistoryItem[];
  total: number;
  page: number;
  limit: number;
}

export interface IMeetingSessionRepository extends IBaseRepository<MeetingSession> {
  /** In-memory entity creation without saving (used with save()). */
  build(data: DeepPartial<MeetingSession>): MeetingSession;

  /** Persist an already-created or mutated entity. */
  save(entity: MeetingSession): Promise<MeetingSession>;

  /**
   * Bulk UPDATE: close stale ACTIVE/PAUSED sessions older than threshold to ENDED.
   */
  cleanupStaleSessions(canvasId: string, staleThreshold: Date): Promise<number>;

  /**
   * Paginated meeting history for a canvas with host name and transcript counts.
   */
  getMeetingHistoryPage(canvasId: string, options: MeetingHistoryPageOptions): Promise<MeetingHistoryPage>;
}
