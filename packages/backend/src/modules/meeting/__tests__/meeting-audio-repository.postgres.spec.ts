import { randomUUID } from 'node:crypto';
import { setTimeout as delay } from 'node:timers/promises';
import { DataSource } from 'typeorm';
import { CreateMeetingAudioJobs1778400000000 } from '../../../migrations/1778400000000-CreateMeetingAudioJobs';
import { AddMeetingClosingLease1778600000000 } from '../../../migrations/1778600000000-AddMeetingClosingLease';
import { MeetingAudioJobRepository, meetingCloseKey, type MeetingAudioInput } from '../repositories/meeting-audio-job.repository';

// Opt in with MEETING_AUDIO_DB_TEST=1. Only the generated schema is written or removed.
const postgresSuite = process.env.MEETING_AUDIO_DB_TEST === '1' ? describe : describe.skip;
const schema = `meeting_audio_qa_${randomUUID().replaceAll('-', '')}`;
const sessionId = '10000000-0000-4000-8000-000000000001';
const secondSession = '10000000-0000-4000-8000-000000000002';
const thirdSession = '10000000-0000-4000-8000-000000000003';
const fourthSession = '10000000-0000-4000-8000-000000000004';
const userId = '20000000-0000-4000-8000-000000000001';
const otherUser = '20000000-0000-4000-8000-000000000002';
const input = {
  sessionId, userId, language: 'ko', audioBuffer: Buffer.alloc(3_000, 5),
  meta: { sourceId: 'recorder-a', chunkSeq: 1 },
} satisfies MeetingAudioInput;
const capacity = { jobs: 16, roomJobs: 8, hostJobs: 16, bytes: 100_000, roomBytes: 30_000, hostBytes: 100_000 };
const outcome = { transcriptText: '합성 발화', startMs: 0, endMs: 1_000, durationMs: 1_000, provider: 'fixture' };

function database(extra?: { options: string }) {
  const url = process.env.MEETING_AUDIO_TEST_DATABASE_URL ?? process.env.DATABASE_URL;
  return new DataSource({
    type: 'postgres',
    ...(url ? { url } : {
      host: process.env.DATABASE_HOST ?? 'localhost', port: Number(process.env.DATABASE_PORT ?? 5432),
      username: process.env.DATABASE_USER ?? 'postgres', password: process.env.DATABASE_PASSWORD ?? '',
      database: process.env.DATABASE_NAME ?? 'dsket_canvas',
    }),
    ...(extra ? { extra: { ...extra, max: 1, connectionTimeoutMillis: 1_500 } } : {}),
  });
}

postgresSuite('MeetingAudioJobRepository against PostgreSQL', () => {
  const admin = database();
  const one = database({ options: `-c search_path=${schema}` });
  const two = database({ options: `-c search_path=${schema}` });
  const first = new MeetingAudioJobRepository(one);
  const second = new MeetingAudioJobRepository(two);

  beforeAll(async () => {
    await admin.initialize();
    await admin.query(`CREATE SCHEMA "${schema}"`);
    await Promise.all([one.initialize(), two.initialize()]);
    await one.query('CREATE TABLE meeting_sessions (id uuid PRIMARY KEY, status text NOT NULL, "hostUserId" uuid NOT NULL)');
    const migration = one.createQueryRunner();
    try {
      await new CreateMeetingAudioJobs1778400000000().up(migration);
      await new AddMeetingClosingLease1778600000000().up(migration);
    } finally {
      await migration.release();
    }
  });

  beforeEach(async () => {
    await one.query('TRUNCATE TABLE meeting_audio_jobs, meeting_sessions');
    await one.query(`INSERT INTO meeting_sessions (id, status, "hostUserId")
      VALUES ($1,'active',$5),($2,'active',$5),($3,'active',$6),($4,'active',$6)`, [
      sessionId, secondSession, thirdSession, fourthSession, userId, otherUser,
    ]);
  });

  afterAll(async () => {
    await Promise.allSettled([one, two].filter(target => target.isInitialized).map(target => target.destroy()));
    if (admin.isInitialized) {
      try { await admin.query(`DROP SCHEMA IF EXISTS "${schema}" CASCADE`); }
      finally { await admin.destroy(); }
    }
  });

  it('commits acceptance before a second connection can deduplicate the same source sequence', async () => {
    const responses = await Promise.all([first.accept(input, capacity), second.accept(input, capacity)]);
    const queued = responses.find(result => result.status === 'queued');
    const duplicate = responses.find(result => result.reason === 'duplicate_chunk');
    expect(queued).toBeDefined();
    expect(duplicate?.jobId).toBe(queued?.jobId);
    await expect(second.progress(sessionId)).resolves.toEqual({ pending: 1, failed: 0 });

    await expect(second.accept({ ...input, userId: otherUser }, capacity)).resolves.toMatchObject({ status: 'queued' });
    await expect(second.accept({ ...input, meta: { ...input.meta, sourceId: 'recorder-b' } }, capacity))
      .resolves.toMatchObject({ status: 'queued' });
    const older = { ...input, meta: { ...input.meta, chunkSeq: 0 } };
    await expect(second.accept(older, capacity)).resolves.toMatchObject({ reason: 'out_of_order_or_stale_chunk' });
    await expect(first.accept({ ...older, meta: { ...older.meta, retransmit: true } }, capacity))
      .resolves.toMatchObject({ status: 'queued' });
    await expect(first.progress(sessionId)).resolves.toEqual({ pending: 4, failed: 0 });
  });

  it('releases the raw byte budget after checkpoint without reserving rejected sequences', async () => {
    const perRoom = { ...capacity, roomBytes: 3_000 };
    const accepted = await first.accept(input, perRoom);
    const next = { ...input, meta: { ...input.meta, chunkSeq: 2 } };
    await expect(second.accept(next, perRoom)).resolves.toMatchObject({ status: 'rejected', reason: 'audio_room_queue_full' });

    const claim = await first.claim(2, 5_000);
    expect(claim?.id).toBe(accepted.jobId);
    expect(claim?.audioBuffer).toEqual(input.audioBuffer);
    await expect(first.checkpoint(claim!, outcome)).resolves.toBe(true);
    await expect(second.accept(next, perRoom)).resolves.toMatchObject({ status: 'queued' });
    await expect(second.claim(2, 5_000)).resolves.toBeUndefined();
  });

  it('limits admissions across rooms owned by one host while another host can enqueue', async () => {
    const perHost = { ...capacity, hostJobs: 1 };
    const ownRoom = { ...input, userId: otherUser };
    const sameHostOtherRoom = { ...input, sessionId: secondSession };
    const admissions = await Promise.all([first.accept(ownRoom, perHost), second.accept(sameHostOtherRoom, perHost)]);
    expect(admissions.filter(result => result.status === 'queued')).toHaveLength(1);
    expect(admissions.filter(result => result.reason === 'audio_host_queue_full')).toHaveLength(1);
    const accepted = admissions[0]?.status === 'queued' ? ownRoom : sameHostOtherRoom;
    const rejected = admissions[0]?.status === 'queued' ? sameHostOtherRoom : ownRoom;

    await expect(second.accept(accepted, perHost)).resolves.toMatchObject({ reason: 'duplicate_chunk' });
    await expect(first.accept({ ...input, sessionId: thirdSession }, perHost)).resolves.toMatchObject({ status: 'queued' });

    const completed = await first.claim(2, 5_000);
    expect(completed?.sessionId).toBe(accepted.sessionId);
    await first.finish(completed!);
    await expect(second.accept(rejected, perHost)).resolves.toMatchObject({ status: 'queued' });
  });

  it('keeps failed raw bytes in the host budget until the job can recover', async () => {
    const perHost = { ...capacity, hostBytes: 3_000 };
    await first.accept(input, perHost);
    const failed = await first.claim(2, 5_000);
    await first.fail(failed!, 'Temporary provider outage', undefined);

    const nextRoom = { ...input, sessionId: secondSession };
    await expect(second.accept(nextRoom, perHost)).resolves.toMatchObject({ reason: 'audio_host_queue_full' });
    await expect(first.accept({ ...input, meta: { ...input.meta, retransmit: true } }, perHost))
      .resolves.toMatchObject({ status: 'queued', jobId: failed?.id });
    const retry = await first.claim(2, 5_000);
    await first.checkpoint(retry!, outcome);
    await expect(second.accept(nextRoom, perHost)).resolves.toMatchObject({ status: 'queued' });
  });

  it('discards only expired failed raw audio, oldest first, and preserves deduplication metadata', async () => {
    const fixtures = [
      { status: 'failed', age: 61 },
      { status: 'failed', age: 31 },
      { status: 'failed', age: 29 },
      { status: 'queued', age: 35 },
      { status: 'processing', age: 35 },
      { status: 'failed', age: 35, checkpoint: true },
    ];
    const ids: string[] = [];
    for (const [index, fixture] of fixtures.entries()) {
      const result = await first.accept({ ...input, meta: { ...input.meta, chunkSeq: index + 1 } }, capacity);
      expect(result.status).toBe('queued');
      ids.push(result.jobId);
      await one.query(`
        UPDATE meeting_audio_jobs SET status = $2, "createdAt" = now() - $3::int * interval '24 hours',
          "audioBuffer" = CASE WHEN $4::boolean THEN NULL ELSE "audioBuffer" END,
          "audioBytes" = CASE WHEN $4::boolean THEN 0 ELSE "audioBytes" END, outcome = $5
         WHERE id = $1
      `, [result.jobId, fixture.status, fixture.age, fixture.checkpoint ?? false, fixture.checkpoint ? outcome : null]);
    }

    await expect(first.discardExpiredFailedAudio(1)).resolves.toBe(1);
    const rows = await one.query(`
      SELECT id, status, "audioBuffer", "audioBytes", meta, outcome
        FROM meeting_audio_jobs ORDER BY "chunkSeq"
    `);
    expect(rows).toEqual([
      expect.objectContaining({ id: ids[0], status: 'done', audioBuffer: null, audioBytes: 0, meta: input.meta }),
      expect.objectContaining({ id: ids[1], status: 'failed', audioBuffer: input.audioBuffer }),
      expect.objectContaining({ id: ids[2], status: 'failed', audioBuffer: input.audioBuffer }),
      expect.objectContaining({ id: ids[3], status: 'queued', audioBuffer: input.audioBuffer }),
      expect.objectContaining({ id: ids[4], status: 'processing', audioBuffer: input.audioBuffer }),
      expect.objectContaining({ id: ids[5], status: 'failed', audioBuffer: null, outcome }),
    ]);
    await expect(first.accept({ ...input, meta: { ...input.meta, retransmit: true } }, capacity))
      .resolves.toEqual({ jobId: ids[0], status: 'rejected', reason: 'duplicate_chunk' });
    await expect(second.discardExpiredFailedAudio(500)).resolves.toBe(1);
    await expect(second.discardExpiredFailedAudio(500)).resolves.toBe(0);
    await expect(first.progress(sessionId)).resolves.toEqual({ pending: 2, failed: 2 });
  });

  it('skips expired rows that a concurrent retry already locked', async () => {
    const accepted = await first.accept(input, capacity);
    const job = await first.claim(2, 5_000);
    await first.fail(job!, 'Temporary provider outage', undefined);
    await one.query(`
      UPDATE meeting_audio_jobs SET "createdAt" = now() - interval '31 days' WHERE id = $1
    `, [accepted.jobId]);

    const retry = one.createQueryRunner();
    await retry.startTransaction();
    try {
      await retry.query("UPDATE meeting_audio_jobs SET status = 'queued' WHERE id = $1", [accepted.jobId]);
      await expect(second.discardExpiredFailedAudio(500)).resolves.toBe(0);
      await retry.commitTransaction();
    } finally {
      if (retry.isTransactionActive) await retry.rollbackTransaction();
      await retry.release();
    }
    const reclaimed = await second.claim(2, 5_000);
    expect(reclaimed).toMatchObject({ id: accepted.jobId, audioBuffer: input.audioBuffer });
  });

  it('does not acknowledge a retry if retention marked its chunk done during admission', async () => {
    const accepted = await first.accept(input, capacity);
    const job = await first.claim(2, 5_000);
    await first.fail(job!, 'Temporary provider outage', undefined);
    const [{ pid }] = await two.query('SELECT pg_backend_pid() AS pid');
    const cleanup = one.createQueryRunner();
    await cleanup.startTransaction();
    let admission: ReturnType<MeetingAudioJobRepository['accept']> | undefined;
    try {
      await cleanup.query(`
        UPDATE meeting_audio_jobs SET status = 'done', "audioBuffer" = NULL, "audioBytes" = 0 WHERE id = $1
      `, [accepted.jobId]);
      admission = second.accept({ ...input, meta: { ...input.meta, retransmit: true } }, capacity);
      let waiting = false;
      for (let attempt = 0; !waiting && attempt < 50; attempt++) {
        const [lock] = await admin.query(`
          SELECT EXISTS (SELECT 1 FROM pg_locks WHERE pid = $1 AND NOT granted) AS waiting
        `, [pid]);
        waiting = lock.waiting;
        if (!waiting) await delay(10);
      }
      expect(waiting).toBe(true);
      await cleanup.commitTransaction();
    } finally {
      if (cleanup.isTransactionActive) await cleanup.rollbackTransaction();
      await cleanup.release();
    }
    await expect(admission).resolves.toEqual({
      jobId: accepted.jobId, status: 'rejected', reason: 'duplicate_chunk',
    });
  });

  it('lets another room complete under load while excluding the head-of-line room and respecting the global worker cap', async () => {
    const slow = await first.accept(input, capacity);
    const [, fast, third] = await Promise.all([
      second.accept({ ...input, meta: { ...input.meta, sourceId: 'recorder-b' } }, capacity),
      first.accept({ ...input, sessionId: secondSession }, capacity),
      second.accept({ ...input, sessionId: thirdSession }, capacity),
    ]);
    const claims = await Promise.all([first.claim(2, 5_000), second.claim(2, 5_000)]);
    const slowClaim = claims.find(item => item?.sessionId === sessionId);
    const fastClaim = claims.find(item => item?.sessionId !== sessionId);
    expect(slowClaim?.id).toBe(slow.jobId);
    expect([fast.jobId, third.jobId]).toContain(fastClaim?.id);
    await expect(second.claim(2, 5_000)).resolves.toBeUndefined();

    await expect(second.finish(fastClaim!)).resolves.toBe(true);
    const available = await second.claim(2, 5_000);
    expect(available?.sessionId).not.toBe(sessionId);
    expect([fast.jobId, third.jobId]).toContain(available?.id);
    await expect(first.progress(sessionId)).resolves.toEqual({ pending: 2, failed: 0 });
  });

  it('recovers an expired worker lease with the saved outcome and fences the old worker', async () => {
    const accepted = await first.accept(input, capacity);
    const original = await first.claim(2, 5_000);
    await expect(first.checkpoint(original!, outcome)).resolves.toBe(true);
    await one.query(`UPDATE meeting_audio_jobs SET "leaseUntil" = now() - interval '1 second' WHERE id = $1`, [accepted.jobId]);

    const recovered = await second.claim(2, 5_000);
    expect(recovered).toMatchObject({ id: accepted.jobId, outcome, audioBuffer: null, audioBytes: 0 });
    expect(recovered?.leaseToken).not.toBe(original?.leaseToken);
    await expect(first.finish(original!)).resolves.toBe(false);
    await expect(second.fail(recovered!, 'Redis unavailable', undefined)).resolves.toBe(true);
    await expect(first.progress(sessionId)).resolves.toEqual({ pending: 0, failed: 1 });

    await expect(first.claimDrain(sessionId, userId, 30_000)).resolves.toEqual(expect.any(String));
    const retry = await first.claim(2, 5_000);
    expect(retry).toMatchObject({ id: accepted.jobId, outcome });
    await expect(first.finish(retry!)).resolves.toBe(true);
    await expect(second.progress(sessionId)).resolves.toEqual({ pending: 0, failed: 0 });
  });

  it('blocks multi-connection intake and a second close while draining but lets the worker finish accepted rows', async () => {
    const accepted = await first.accept(input, capacity);
    const token = await first.claimDrain(sessionId, userId, 30_000);
    const extra = { ...input, meta: { ...input.meta, chunkSeq: 2 } };
    expect(token).toEqual(expect.any(String));
    await expect(second.accept(extra, capacity)).resolves.toMatchObject({ reason: 'audio_session_draining' });
    await expect(second.claimDrain(sessionId, userId, 30_000)).resolves.toBeNull();
    const claimed = await second.claim(2, 5_000);
    expect(claimed?.id).toBe(accepted.jobId);
    await expect(second.finish(claimed!)).resolves.toBe(true);
    await expect(first.progress(sessionId)).resolves.toEqual({ pending: 0, failed: 0 });
    await one.query(`UPDATE meeting_sessions SET status = 'ended', "closingToken" = NULL, "closingLeaseUntil" = NULL WHERE id = $1`, [sessionId]);
    await expect(second.accept(input, capacity)).resolves.toMatchObject({ reason: 'audio_session_closed' });
    await expect(first.releaseDrain(sessionId, token!)).resolves.toBe(false);
  });

  it('claims four rooms and can continue querying with only one connection per pool', async () => {
    const claims = await Promise.all([
      first.claimDrain(sessionId, userId, 30_000),
      second.claimDrain(secondSession, userId, 30_000),
      first.claimDrain(thirdSession, otherUser, 30_000),
      second.claimDrain(fourthSession, otherUser, 30_000),
    ]);
    expect(claims).toEqual(Array.from({ length: 4 }, () => expect.any(String)));
    expect(new Set(claims).size).toBe(4);
    await expect(first.progress(sessionId)).resolves.toEqual({ pending: 0, failed: 0 });
    await expect(second.progress(secondSession)).resolves.toEqual({ pending: 0, failed: 0 });
  });

  it('waits for an in-flight admission transaction before claiming a drain', async () => {
    const [{ pid }] = await two.query('SELECT pg_backend_pid() AS pid');
    const admission = one.createQueryRunner();
    await admission.startTransaction();
    let claiming: Promise<string | null> | undefined;
    try {
      await admission.query('SELECT pg_advisory_xact_lock_shared(hashtextextended($1, 0))', [meetingCloseKey(sessionId)]);
      claiming = second.claimDrain(sessionId, userId, 30_000);
      let waiting = false;
      for (let attempt = 0; !waiting && attempt < 50; attempt++) {
        const [lock] = await admin.query(`
          SELECT EXISTS (
            SELECT 1 FROM pg_locks WHERE pid = $1 AND locktype = 'advisory' AND NOT granted
          ) AS waiting
        `, [pid]);
        waiting = lock.waiting;
        if (!waiting) await delay(10);
      }
      expect(waiting).toBe(true);
    } finally {
      await admission.commitTransaction();
      await admission.release();
    }
    expect(await claiming).toEqual(expect.any(String));
  });

  it('keeps an expired drain closed until recovery and fences the former owner', async () => {
    await expect(first.claimDrain(sessionId, otherUser, 30_000)).resolves.toBeNull();
    const original = await first.claimDrain(sessionId, userId, 30_000);
    await expect(first.renewDrain(sessionId, original!, 30_000)).resolves.toBe(true);
    await expect(second.findExpiredDrains(4)).resolves.toEqual([]);
    await one.query(`UPDATE meeting_sessions SET "closingLeaseUntil" = now() - interval '1 second' WHERE id = $1`, [sessionId]);

    await expect(second.findExpiredDrains(4)).resolves.toEqual([{ id: sessionId, hostUserId: userId }]);
    await expect(second.accept(input, capacity)).resolves.toMatchObject({ reason: 'audio_session_draining' });
    await expect(first.renewDrain(sessionId, original!, 30_000)).resolves.toBe(false);
    await expect(first.releaseDrain(sessionId, original!)).resolves.toBe(false);
    const recovered = await second.claimDrain(sessionId, userId, 30_000);
    expect(recovered).toEqual(expect.any(String));
    expect(recovered).not.toBe(original);
    await expect(first.releaseDrain(sessionId, original!)).resolves.toBe(false);
    await expect(second.releaseDrain(sessionId, recovered!)).resolves.toBe(true);
    await expect(first.accept(input, capacity)).resolves.toMatchObject({ status: 'queued' });
  });
});
