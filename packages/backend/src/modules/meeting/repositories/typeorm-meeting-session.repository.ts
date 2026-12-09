import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { DeepPartial, Repository } from 'typeorm';
import { MeetingSession, MeetingStatus } from '../../../entities/meeting-session.entity';
import { TypeOrmBaseRepository } from '../../../common/database';
import {
  IMeetingSessionRepository,
  MeetingHistoryItem,
  MeetingHistoryPage,
  MeetingHistoryPageOptions,
} from './meeting-session.repository.interface';

@Injectable()
export class TypeOrmMeetingSessionRepository
  extends TypeOrmBaseRepository<MeetingSession>
  implements IMeetingSessionRepository
{
  constructor(
    @InjectRepository(MeetingSession)
    repo: Repository<MeetingSession>,
  ) {
    super(repo);
  }

  build(data: DeepPartial<MeetingSession>): MeetingSession {
    return this.repo.create(data);
  }

  async save(entity: MeetingSession): Promise<MeetingSession> {
    return this.repo.save(entity);
  }

  async cleanupStaleSessions(canvasId: string, staleThreshold: Date): Promise<number> {
    const result = await this.repo
      .createQueryBuilder()
      .update(MeetingSession)
      .set({ status: MeetingStatus.ENDED, endedAt: new Date() })
      .where('"canvasId" = :canvasId', { canvasId })
      .andWhere('status IN (:...statuses)', {
        statuses: [MeetingStatus.ACTIVE, MeetingStatus.PAUSED],
      })
      .andWhere('"createdAt" < :threshold', { threshold: staleThreshold })
      .execute();

    return result.affected ?? 0;
  }

  async getMeetingHistoryPage(
    canvasId: string,
    options: MeetingHistoryPageOptions,
  ): Promise<MeetingHistoryPage> {
    const page = options.page || 1;
    const limit = Math.min(options.limit || 20, 100);
    const offset = (page - 1) * limit;

    const qb = this.repo
      .createQueryBuilder('s')
      .leftJoin('s.host', 'host')
      .addSelect(['host.id', 'host.name'])
      .loadRelationCountAndMap('s.transcriptCount', 's.transcripts')
      .where('s.canvasId = :canvasId', { canvasId });

    if (options.status) {
      qb.andWhere('s.status = :status', { status: options.status });
    }

    const total = await qb.getCount();

    const sessions = await qb.orderBy('s.createdAt', 'DESC').skip(offset).take(limit).getMany();

    type SessionWithCount = MeetingSession & { transcriptCount?: number };
    const items: MeetingHistoryItem[] = (sessions as SessionWithCount[]).map(s => ({
      id: s.id,
      canvasId: s.canvasId,
      title: s.title,
      status: s.status,
      hostUserId: s.hostUserId,
      hostName: s.host?.name ?? null,
      language: s.language,
      totalDurationSeconds: s.totalDurationSeconds,
      transcriptCount: s.transcriptCount ?? 0,
      creditsUsed: s.creditsUsed ?? 0,
      hasDiagramSnapshot: s.diagramSnapshot !== null,
      ...(s.options?.agendaMode ? { agendaMode: true } : {}),
      hasSummary: s.summary !== null,
      summary: s.summary ?? null,
      startedAt: s.startedAt,
      endedAt: s.endedAt,
      createdAt: s.createdAt,
    }));

    return { items, total, page, limit };
  }
}
