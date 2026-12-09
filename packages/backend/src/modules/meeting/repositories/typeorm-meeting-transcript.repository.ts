import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { DeepPartial, Repository } from 'typeorm';
import { MeetingTranscript } from '../../../entities/meeting-transcript.entity';
import { TypeOrmBaseRepository } from '../../../common/database';
import {
  IMeetingTranscriptRepository,
  TranscriptSearchOptions,
  TranscriptSearchPage,
} from './meeting-transcript.repository.interface';

@Injectable()
export class TypeOrmMeetingTranscriptRepository
  extends TypeOrmBaseRepository<MeetingTranscript>
  implements IMeetingTranscriptRepository
{
  constructor(
    @InjectRepository(MeetingTranscript)
    repo: Repository<MeetingTranscript>,
  ) {
    super(repo);
  }

  build(data: DeepPartial<MeetingTranscript>): MeetingTranscript {
    return this.repo.create(data);
  }

  async save(entity: MeetingTranscript): Promise<MeetingTranscript> {
    return this.repo.save(entity);
  }

  async searchTranscripts(
    userId: string,
    tsQuery: string,
    options: TranscriptSearchOptions,
  ): Promise<TranscriptSearchPage> {
    const page = options.page || 1;
    const limit = Math.min(options.limit || 20, 100);
    const offset = (page - 1) * limit;

    const qb = this.repo
      .createQueryBuilder('t')
      .innerJoin('t.session', 's')
      .innerJoin('s.canvas', 'c')
      .addSelect(`ts_rank(t."search_vector", to_tsquery('simple', :tsQuery))`, 'rank')
      .addSelect(
        `ts_headline('simple', t."text", to_tsquery('simple', :tsQuery), 'StartSel=<mark>, StopSel=</mark>, MaxWords=35, MinWords=15')`,
        'highlight',
      )
      .where(`t."search_vector" @@ to_tsquery('simple', :tsQuery)`, { tsQuery })
      .andWhere('c."ownerId" = :userId', { userId });

    if (options.canvasId) {
      qb.andWhere('s."canvasId" = :canvasId', { canvasId: options.canvasId });
    }

    const total = await qb.getCount();

    const rawResults = await qb
      .orderBy('rank', 'DESC')
      .addOrderBy('t."createdAt"', 'DESC')
      .offset(offset)
      .limit(limit)
      .getRawAndEntities();

    const items = rawResults.raw.flatMap((row: Record<string, unknown>, i: number) => {
      const entity = rawResults.entities[i];
      if (!entity) return [];

      return {
        id: entity.id,
        sessionId: entity.sessionId,
        canvasId:
          (row['s_canvasId'] as string) ??
          (entity as unknown as { session?: { canvasId?: string } }).session?.canvasId,
        speakerName: entity.speakerName,
        text: entity.text,
        highlight: (row['highlight'] as string) || entity.text,
        startMs: entity.startMs,
        endMs: entity.endMs,
        rank: parseFloat(row['rank'] as string) || 0,
        createdAt: entity.createdAt,
      };
    });

    return { items, total, page, limit };
  }
}
