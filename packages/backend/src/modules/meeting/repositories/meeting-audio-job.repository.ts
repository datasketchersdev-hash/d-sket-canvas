import { Injectable, Optional } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { DataSource } from 'typeorm';
import { withAdvisoryLock } from '../../../common/db/advisory-lock';
import { MeetingAudioJob, type MeetingAudioMetadata, type MeetingAudioOutcome } from '../../../entities/meeting-audio-job.entity';
import { MeetingStatus } from '../../../entities/meeting-session.entity';
import { BetaService } from '../../beta/beta.service';

export interface MeetingAudioInput {
  sessionId: string;
  userId: string;
  language: string;
  audioBuffer: Buffer;
  audioMimeType?: string | undefined;
  betaDurationMs?: number | undefined;
  meta: MeetingAudioMetadata;
}

export interface MeetingAudioAcceptance {
  jobId: string;
  status: 'queued' | 'rejected' | 'skipped';
  reason?: string | undefined;
}

export interface MeetingAudioCapacity {
  jobs: number;
  roomJobs: number;
  hostJobs: number;
  bytes: number;
  roomBytes: number;
  hostBytes: number;
}

export interface MeetingAudioClaim extends MeetingAudioJob {
  leaseToken: string;
}

export const meetingCloseKey = (sessionId: string) => `meeting-audio:close:${sessionId}`;
const CLAIM_GUARD = 'meeting-audio:claim';
const INTAKE_GUARD = 'meeting-audio:intake';

@Injectable()
export class MeetingAudioJobRepository {
  constructor(private readonly db: DataSource, @Optional() private readonly beta?: BetaService) {}

  async accept(input: MeetingAudioInput, capacity: MeetingAudioCapacity): Promise<MeetingAudioAcceptance> {
    const sourceId = input.meta.sourceId?.trim() || '';
    const chunkSeq = input.meta.chunkSeq;
    const source = [input.sessionId, input.userId, sourceId, chunkSeq];

    return this.db.transaction(async manager => {
      const [admission] = await manager.query<{ allowed: boolean }[]>(
        'SELECT pg_try_advisory_xact_lock_shared(hashtextextended($1, 0)) AS allowed',
        [meetingCloseKey(input.sessionId)],
      );
      if (!admission?.allowed) return { jobId: '', status: 'rejected', reason: 'audio_session_draining' };

      const metered = this.beta?.enabled === true;
      const betaSessionFields = metered
        ? `, "createdAt" >= now() - interval '60 minutes' AS "withinBetaTime",
               options->>'transcriptEnabled' IS DISTINCT FROM 'false' AS "transcriptionAllowed"`
        : '';
      const [session] = await manager.query<Array<{
        status: MeetingStatus; hostUserId: string; closing: boolean; withinBetaTime: boolean; transcriptionAllowed: boolean;
      }>>(`
        SELECT status, "hostUserId", "closingToken" IS NOT NULL AS closing${betaSessionFields}
          FROM "meeting_sessions" WHERE id = $1
      `, [input.sessionId]);
      if (!session || session.status === MeetingStatus.ENDED) {
        return { jobId: '', status: 'rejected', reason: 'audio_session_closed' };
      }
      if (session.closing) return { jobId: '', status: 'rejected', reason: 'audio_session_draining' };
      if (metered && !session.withinBetaTime) return { jobId: '', status: 'rejected', reason: 'beta_meeting_limit' };
      if (metered && !session.transcriptionAllowed) return { jobId: '', status: 'rejected', reason: 'audio_transcription_disabled' };
      const bytes = input.audioBuffer.byteLength;
      if (bytes < 2_000) return { jobId: '', status: 'skipped', reason: 'chunk_too_small' };

      return withAdvisoryLock(manager, INTAKE_GUARD, async () => {
        if (chunkSeq !== undefined) {
          const comparison = input.meta.retransmit ? '=' : '>=';
          const [previous] = await manager.query<Pick<MeetingAudioJob, 'id' | 'status' | 'chunkSeq'>[]>(`
            SELECT id, status, "chunkSeq" FROM "meeting_audio_jobs"
             WHERE "sessionId" = $1 AND "userId" = $2 AND "sourceId" = $3 AND "chunkSeq" ${comparison} $4
             ORDER BY "chunkSeq" LIMIT 1
          `, source);
          if (previous) {
            if (Number(previous.chunkSeq) !== chunkSeq) {
              return { jobId: '', status: 'rejected', reason: 'out_of_order_or_stale_chunk' };
            }
            if (previous.status === 'failed' && input.meta.retransmit) {
              let newKind: 'standard' | 'coupon' | null = null;
              if (metered) {
                const [usage] = await manager.query<Array<{ durationMs: number; status: string }>>(
                  'SELECT "durationMs", status FROM canvas_beta_audio_usage WHERE "jobId" = $1', [previous.id],
                );
                if (!usage) return { jobId: previous.id, status: 'rejected', reason: 'duplicate_chunk' };
                if (usage.status === 'released') {
                  newKind = await this.beta!.reserveAudio(manager, session.hostUserId, usage.durationMs);
                  if (!newKind) return { jobId: previous.id, status: 'rejected', reason: 'beta_minutes_exhausted' };
                }
              }
              const [requeued] = await manager.query<{ id: string }[]>(`
                WITH changed AS (
                  UPDATE "meeting_audio_jobs"
                     SET status = 'queued', attempts = 0, "nextAttemptAt" = now(), "lastError" = NULL
                   WHERE id = $1 AND status = 'failed' RETURNING id
                )
                SELECT id FROM changed
              `, [previous.id]);
              if (requeued) {
                if (newKind) {
                  await manager.query(
                    'UPDATE canvas_beta_audio_usage SET kind = $2, status = \'held\' WHERE "jobId" = $1',
                    [requeued.id, newKind],
                  );
                }
                return { jobId: requeued.id, status: 'queued' };
              }
            }
            return { jobId: previous.id, status: 'rejected', reason: 'duplicate_chunk' };
          }
        }

        const [usage] = await manager.query<{
          jobs: number; roomJobs: number; hostJobs: number;
          bytes: string; roomBytes: string; hostBytes: string;
        }[]>(`
          SELECT COUNT(*)::int AS jobs,
                 COUNT(*) FILTER (WHERE job."sessionId" = $1)::int AS "roomJobs",
                 COUNT(*) FILTER (WHERE room."hostUserId" = $2)::int AS "hostJobs",
                 COALESCE(SUM(job."audioBytes"), 0) AS bytes,
                 COALESCE(SUM(job."audioBytes") FILTER (WHERE job."sessionId" = $1), 0) AS "roomBytes",
                 COALESCE(SUM(job."audioBytes") FILTER (WHERE room."hostUserId" = $2), 0) AS "hostBytes"
            FROM "meeting_audio_jobs" job
            JOIN "meeting_sessions" room ON room.id = job."sessionId"
           WHERE job.status <> 'done'
        `, [input.sessionId, session.hostUserId]);
        if (!usage || usage.jobs >= capacity.jobs || Number(usage.bytes) + bytes > capacity.bytes) {
          return { jobId: '', status: 'rejected', reason: 'audio_queue_full' };
        }
        if (usage.roomJobs >= capacity.roomJobs || Number(usage.roomBytes) + bytes > capacity.roomBytes) {
          return { jobId: '', status: 'rejected', reason: 'audio_room_queue_full' };
        }
        if (usage.hostJobs >= capacity.hostJobs || Number(usage.hostBytes) + bytes > capacity.hostBytes) {
          return { jobId: '', status: 'rejected', reason: 'audio_host_queue_full' };
        }

        let kind: 'standard' | 'coupon' | null = null;
        if (metered) {
          const [streamUsage] = await manager.query<Array<{ streams: number; known: boolean }>>(`
            WITH live_sources AS (
              SELECT DISTINCT job."sessionId", job."userId", job."sourceId"
              FROM meeting_audio_jobs job JOIN meeting_sessions room ON room.id = job."sessionId"
              WHERE job."createdAt" >= now() - interval '15 seconds' AND room.status IN ('active', 'paused')
              AND room."createdAt" >= now() - interval '60 minutes'
            )
            SELECT count(*)::int AS streams,
                   COALESCE(bool_or("sessionId" = $1 AND "userId" = $2 AND "sourceId" = $3), false) AS known
            FROM live_sources
          `, [input.sessionId, input.userId, sourceId]);
          if (!streamUsage || (streamUsage.streams >= 2 && !streamUsage.known)) {
            return { jobId: '', status: 'rejected', reason: 'beta_microphone_capacity' };
          }
          if (!input.betaDurationMs) return { jobId: '', status: 'rejected', reason: 'beta_media_duration_required' };
          kind = await this.beta!.reserveAudio(manager, session.hostUserId, input.betaDurationMs);
          if (!kind) return { jobId: '', status: 'rejected', reason: 'beta_minutes_exhausted' };
        }

        const jobId = randomUUID();
        await manager.query(`
          INSERT INTO "meeting_audio_jobs"
            (id, "sessionId", "userId", "sourceId", "chunkSeq", language, meta, "audioBuffer", "audioBytes", status, "nextAttemptAt")
          VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, 'queued', now())
        `, [jobId, input.sessionId, input.userId, sourceId, chunkSeq ?? null, input.language, {
          ...input.meta, mimeType: input.meta.mimeType ?? input.audioMimeType,
        }, input.audioBuffer, bytes]);
        if (kind) {
          await manager.query(`
            INSERT INTO canvas_beta_audio_usage ("jobId", "userId", kind, "durationMs", status)
            VALUES ($1, $2, $3, $4, 'held')
          `, [jobId, session.hostUserId, kind, input.betaDurationMs]);
        }
        return { jobId, status: 'queued' };
      });
    });
  }

  async claim(maxWorkers: number, leaseMs: number): Promise<MeetingAudioClaim | undefined> {
    return this.db.transaction(manager => withAdvisoryLock(manager, CLAIM_GUARD, async () => {
      const [job] = await manager.query<MeetingAudioClaim[]>(`
        WITH candidate AS (
          SELECT job.id
            FROM "meeting_audio_jobs" job
           WHERE (
             (job.status = 'queued' AND job."nextAttemptAt" <= now())
             OR (job.status = 'processing' AND job."leaseUntil" <= now())
           )
             AND (SELECT COUNT(*) FROM "meeting_audio_jobs" active
                   WHERE active.status = 'processing' AND active."leaseUntil" > now()) < $1
             AND NOT EXISTS (
               SELECT 1 FROM "meeting_audio_jobs" earlier
                WHERE earlier."sessionId" = job."sessionId" AND earlier."queueOrder" < job."queueOrder"
                  AND earlier.status IN ('queued', 'processing')
             )
             AND NOT EXISTS (
               SELECT 1 FROM "meeting_audio_jobs" active
                WHERE active."sessionId" = job."sessionId" AND active.status = 'processing'
                  AND active.id <> job.id AND active."leaseUntil" > now()
             )
           ORDER BY job."queueOrder"
           FOR UPDATE OF job SKIP LOCKED LIMIT 1
        ), claimed AS (
          UPDATE "meeting_audio_jobs" job SET status = 'processing', "leaseToken" = $2,
                 "leaseUntil" = now() + $3::int * interval '1 millisecond'
            FROM candidate WHERE job.id = candidate.id
          RETURNING job.*
        )
        SELECT * FROM claimed
      `, [maxWorkers, randomUUID(), leaseMs]);
      return job;
    }));
  }

  async renew(job: MeetingAudioClaim, leaseMs: number): Promise<boolean> {
    return this.updateClaim(job, `"leaseUntil" = now() + $3::int * interval '1 millisecond'`, [leaseMs]);
  }

  async checkpoint(job: MeetingAudioClaim, outcome: MeetingAudioOutcome): Promise<boolean> {
    return this.updateClaim(job, 'outcome = $3, "audioBuffer" = NULL, "audioBytes" = 0', [outcome]);
  }

  async finish(job: MeetingAudioClaim, chargeUsage = true): Promise<boolean> {
    return this.updateClaim(job, `status = 'done', "leaseToken" = NULL, "leaseUntil" = NULL,
      "audioBuffer" = NULL, "audioBytes" = 0, outcome = NULL, "lastError" = NULL`, [], chargeUsage ? 'charged' : 'released');
  }

  async fail(job: MeetingAudioClaim, reason: string, delayMs: number | undefined): Promise<boolean> {
    return this.updateClaim(job, `status = $3, attempts = attempts + 1, "lastError" = $4,
      "nextAttemptAt" = now() + $5::int * interval '1 millisecond', "leaseUntil" = NULL, "leaseToken" = NULL`,
      [delayMs === undefined ? 'failed' : 'queued', reason.slice(0, 512), delayMs ?? 0],
      delayMs === undefined ? 'released' : undefined);
  }

  async discardExpiredFailedAudio(limit: number): Promise<number> {
    const [result] = await this.db.query<{ count: number }[]>(`
      WITH expired AS (
        SELECT id FROM "meeting_audio_jobs"
         WHERE status = 'failed' AND "audioBuffer" IS NOT NULL
           AND "createdAt" < now() - interval '720 hours'
         ORDER BY "createdAt", id
         LIMIT $1 FOR UPDATE SKIP LOCKED
      ), discarded AS (
        UPDATE "meeting_audio_jobs" job
           SET status = 'done', "audioBuffer" = NULL, "audioBytes" = 0
          FROM expired
         WHERE job.id = expired.id AND job.status = 'failed' AND job."audioBuffer" IS NOT NULL
           AND job."createdAt" < now() - interval '720 hours'
        RETURNING job.id
      )
      SELECT COUNT(*)::int AS count FROM discarded
    `, [limit]);
    return result?.count ?? 0;
  }

  private async updateClaim(
    job: MeetingAudioClaim,
    mutation: string,
    values: unknown[] = [],
    settlement?: 'charged' | 'released',
  ): Promise<boolean> {
    const parameters = [job.id, job.leaseToken, ...values];
    const usageUpdate = settlement && this.beta?.enabled
      ? `, settled AS (
          UPDATE canvas_beta_audio_usage SET status = $${parameters.push(settlement)}
          WHERE "jobId" IN (SELECT id FROM changed) AND status = 'held' RETURNING "jobId"
        )`
      : '';
    const rows = await this.db.query<{ id: string }[]>(`
      WITH changed AS (
        UPDATE "meeting_audio_jobs" SET ${mutation}
         WHERE id = $1 AND "leaseToken" = $2 AND status = 'processing' RETURNING id
      )${usageUpdate}
      SELECT id FROM changed
    `, parameters);
    return rows.length === 1;
  }

  async claimDrain(sessionId: string, userId: string, leaseMs: number): Promise<string | null> {
    return this.db.transaction(async manager => {
      // Wait for in-flight admissions to commit before recording the durable gate.
      await manager.query('SELECT pg_advisory_xact_lock(hashtextextended($1, 0))', [meetingCloseKey(sessionId)]);
      const [claim] = await manager.query<{ token: string }[]>(`
        WITH changed AS (
          UPDATE "meeting_sessions"
             SET "closingToken" = $3, "closingLeaseUntil" = clock_timestamp() + $4::int * interval '1 millisecond'
           WHERE id = $1 AND "hostUserId" = $2 AND status <> 'ended'
             AND ("closingToken" IS NULL OR "closingLeaseUntil" <= clock_timestamp())
          RETURNING "closingToken" AS token
        )
        SELECT token FROM changed
      `, [sessionId, userId, randomUUID(), leaseMs]);
      if (!claim) return null;

      await manager.query(`
        UPDATE "meeting_audio_jobs" SET status = 'queued', attempts = 0, "nextAttemptAt" = now(), "lastError" = NULL
         WHERE "sessionId" = $1 AND status = 'failed'
         ${this.excludeReleasedBetaFailures()}
      `, [sessionId]);
      return claim.token;
    });
  }

  async renewDrain(sessionId: string, token: string, leaseMs: number): Promise<boolean> {
    const changed = await this.db.query<{ id: string }[]>(`
      WITH renewed AS (
        UPDATE "meeting_sessions" SET "closingLeaseUntil" = clock_timestamp() + $3::int * interval '1 millisecond'
         WHERE id = $1 AND "closingToken" = $2 AND "closingLeaseUntil" > clock_timestamp() AND status <> 'ended'
        RETURNING id
      )
      SELECT id FROM renewed
    `, [sessionId, token, leaseMs]);
    return changed.length === 1;
  }

  async releaseDrain(sessionId: string, token: string): Promise<boolean> {
    const changed = await this.db.query<{ id: string }[]>(`
      WITH released AS (
        UPDATE "meeting_sessions" SET "closingToken" = NULL, "closingLeaseUntil" = NULL
         WHERE id = $1 AND "closingToken" = $2 AND "closingLeaseUntil" > clock_timestamp() AND status <> 'ended'
        RETURNING id
      )
      SELECT id FROM released
    `, [sessionId, token]);
    return changed.length === 1;
  }

  async findExpiredDrains(limit: number): Promise<Array<{ id: string; hostUserId: string }>> {
    return this.db.query(`
      SELECT id, "hostUserId" FROM "meeting_sessions"
       WHERE "closingLeaseUntil" <= now() AND "closingToken" IS NOT NULL AND status <> 'ended'
       ORDER BY "closingLeaseUntil", id LIMIT $1
    `, [limit]);
  }

  async progress(sessionId: string): Promise<{ pending: number; failed: number }> {
    const [result] = await this.db.query<{ pending: number; failed: number }[]>(`
      SELECT COUNT(*) FILTER (WHERE status IN ('queued', 'processing'))::int AS pending,
             COUNT(*) FILTER (WHERE status = 'failed' ${this.excludeReleasedBetaFailures()})::int AS failed
        FROM "meeting_audio_jobs" WHERE "sessionId" = $1 AND status <> 'done'
    `, [sessionId]);
    return result ?? { pending: 0, failed: 0 };
  }

  private excludeReleasedBetaFailures(): string {
    return this.beta?.enabled
      ? 'AND NOT EXISTS (SELECT 1 FROM canvas_beta_audio_usage b WHERE b."jobId" = meeting_audio_jobs.id AND b.status = \'released\')'
      : '';
  }
}
