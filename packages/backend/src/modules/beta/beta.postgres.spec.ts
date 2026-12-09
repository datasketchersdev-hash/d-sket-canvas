import { randomUUID } from 'node:crypto';
import { ConfigService } from '@nestjs/config';
import { DataSource } from 'typeorm';
import { CreateMeetingAudioJobs1778400000000 } from '../../migrations/1778400000000-CreateMeetingAudioJobs';
import { AddMeetingClosingLease1778600000000 } from '../../migrations/1778600000000-AddMeetingClosingLease';
import { AddCanvasBetaAccess1778700000000 } from '../../migrations/1778700000000-AddCanvasBetaAccess';
import { MeetingAudioJobRepository } from '../meeting/repositories/meeting-audio-job.repository';
import { BetaService } from './beta.service';

const postgres = process.env.CANVAS_BETA_DB_TEST === '1' ? describe : describe.skip;
const schema = `canvas_beta_qa_${randomUUID().replaceAll('-', '')}`;
const firstUser = randomUUID();
const secondUser = randomUUID();
const sessionId = randomUUID();
const capacity = { jobs: 30, roomJobs: 12, hostJobs: 12, bytes: 300000, roomBytes: 60000, hostBytes: 60000 };

function source(scoped = false) {
  return new DataSource({
    type: 'postgres',
    host: process.env.DATABASE_HOST ?? 'localhost',
    port: Number(process.env.DATABASE_PORT ?? 5432),
    username: process.env.DATABASE_USER ?? 'postgres',
    password: process.env.DATABASE_PASSWORD ?? '',
    database: process.env.DATABASE_NAME ?? 'canvas_dev',
    extra: scoped ? { options: `-c search_path=${schema}`, max: 4 } : { max: 1 },
  });
}

postgres('Canvas beta against PostgreSQL', () => {
  const admin = source();
  const one = source(true);
  const two = source(true);
  const launch = new Date(Date.now() - 7 * 86_400_000).toISOString();
  const config = new ConfigService({ BETA_ACCESS_ENABLED: 'true', BETA_STARTED_AT: launch });
  const beta = new BetaService(one, config);
  const concurrent = new BetaService(two, config);
  const jobs = new MeetingAudioJobRepository(one, beta);
  const input = (sequence: number, milliseconds = 4_000) => ({
    sessionId, userId: firstUser, language: 'ko', audioBuffer: Buffer.alloc(3_000, 5),
    meta: { sourceId: 'qa-mic', chunkSeq: sequence }, betaDurationMs: milliseconds,
  });

  beforeAll(async () => {
    await admin.initialize();
    await admin.query(`CREATE SCHEMA "${schema}"`);
    await Promise.all([one.initialize(), two.initialize()]);
    await one.query(`
      CREATE TABLE users (id uuid PRIMARY KEY, provider text NOT NULL, "createdAt" timestamptz NOT NULL DEFAULT now());
      CREATE TABLE meeting_sessions (
        id uuid PRIMARY KEY, status text NOT NULL, "hostUserId" uuid NOT NULL,
        options jsonb NOT NULL, "createdAt" timestamptz NOT NULL DEFAULT now()
      )
    `);
    const migration = one.createQueryRunner();
    try {
      await new CreateMeetingAudioJobs1778400000000().up(migration);
      await new AddMeetingClosingLease1778600000000().up(migration);
      await new AddCanvasBetaAccess1778700000000().up(migration);
    } finally {
      await migration.release();
    }
  });

  beforeEach(async () => {
    await one.query('TRUNCATE canvas_beta_coupons, meeting_sessions, users CASCADE');
    await one.query('INSERT INTO users (id, provider) VALUES ($1, \'google\'), ($2, \'local\')', [firstUser, secondUser]);
    await one.query(`
      INSERT INTO meeting_sessions (id, status, "hostUserId", options)
      VALUES ($1, 'active', $2, '{"agendaMode":true,"transcriptEnabled":true}')
    `, [sessionId, firstUser]);
  });

  afterAll(async () => {
    await Promise.allSettled([one, two].filter(db => db.isInitialized).map(db => db.destroy()));
    if (admin.isInitialized) {
      try { await admin.query(`DROP SCHEMA IF EXISTS "${schema}" CASCADE`); }
      finally { await admin.destroy(); }
    }
  });

  const create = (code: string, maxClaims = 5) => beta.createCoupon({
    code, campaign: code.toLowerCase(), maxClaims, expiresAt: new Date(Date.now() + 60_000).toISOString(),
  });

  it('grants an ordinary hour and one ten-hour coupon across all channels', async () => {
    await expect(beta.status(firstUser)).resolves.toMatchObject({
      kind: 'standard', remainingSeconds: 3600, couponRedeemed: false, surveyStatus: 'pending',
    });
    await create('CHANNEL_A');
    await create('CHANNEL_B');
    const results = await Promise.allSettled([
      beta.redeem(firstUser, ' channel_a '), concurrent.redeem(firstUser, 'CHANNEL_B'),
    ]);
    expect(results.filter(result => result.status === 'fulfilled')).toHaveLength(1);
    const chosen = results[0]?.status === 'fulfilled' ? 'CHANNEL_A' : 'CHANNEL_B';
    await expect(beta.redeem(firstUser, chosen)).resolves.toMatchObject({
      kind: 'coupon', remainingSeconds: 36000, couponRedeemed: true,
    });
    await one.query("UPDATE canvas_beta_redemptions SET \"redeemedAt\" = now() - interval '31 days'");
    await expect(beta.status(firstUser)).resolves.toMatchObject({ remainingSeconds: 0, couponRedeemed: true });
    await expect(beta.redeem(firstUser, chosen === 'CHANNEL_A' ? 'CHANNEL_B' : 'CHANNEL_A'))
      .rejects.toMatchObject({ response: { code: 'BETA_COUPON_USED' } });
  });

  it('enforces the last campaign slot across two accounts, including an existing email account', async () => {
    await create('LAST_SLOT', 1);
    await expect(beta.status(secondUser)).resolves.toMatchObject({ surveyStatus: 'ineligible', remainingSeconds: 3600 });
    const results = await Promise.allSettled([beta.redeem(secondUser, 'LAST_SLOT'), concurrent.redeem(firstUser, 'LAST_SLOT')]);
    expect(results.filter(result => result.status === 'fulfilled')).toHaveLength(1);
    expect(results.find(result => result.status === 'rejected')).toMatchObject({ reason: { response: { code: 'BETA_COUPON_EXHAUSTED' } } });
  });

  it('expires new accounts from signup and existing accounts from their first visit', async () => {
    await one.query(`UPDATE users SET "createdAt" = now() - interval '48 hours' WHERE id = $1`, [firstUser]);
    const [account] = await one.query<{ createdAt: Date }[]>(`
      SELECT "createdAt" FROM users WHERE id = $1
    `, [firstUser]);
    await one.query(`UPDATE users SET "createdAt" = now() - interval '90 days' WHERE id = $1`, [secondUser]);
    const [recent, existing] = await Promise.all([beta.status(firstUser), beta.status(secondUser)]);
    expect(recent.expiresAt).toBe(new Date(account!.createdAt.getTime() + 30 * 86_400_000).toISOString());
    expect(Date.parse(existing.expiresAt!)).toBeGreaterThan(Date.parse(recent.expiresAt!));
  });

  it('stores skipping without answers and keeps the first completion', async () => {
    await expect(beta.submitSurvey(firstUser, true, { role: 'design' })).resolves.toMatchObject({ surveyStatus: 'skipped' });
    await expect(concurrent.submitSurvey(firstUser, false, { role: 'product' })).resolves.toMatchObject({ surveyStatus: 'skipped' });
    expect(await one.query('SELECT status, answers FROM canvas_beta_surveys')).toEqual([{ status: 'skipped', answers: null }]);
  });

  it('offers the standalone survey to new email accounts without provisioning a beta trial', async () => {
    await one.query(`UPDATE users SET "createdAt" = now() - interval '30 days' WHERE id = $1`, [firstUser]);
    const standalone = new BetaService(one, new ConfigService({
      BETA_ACCESS_ENABLED: 'false', BETA_SURVEY_ENABLED: 'true', BETA_SURVEY_STARTED_AT: launch,
    }));
    await expect(standalone.status(firstUser)).resolves.toMatchObject({ enabled: false, surveyStatus: 'ineligible' });
    await expect(standalone.status(secondUser)).resolves.toMatchObject({ enabled: false, surveyStatus: 'pending' });
    await expect(standalone.submitSurvey(secondUser, false, { role: 'design' }))
      .resolves.toMatchObject({ enabled: false, surveyStatus: 'answered' });
    await expect(standalone.report()).resolves.toMatchObject({ survey: { answered: 1 } });
    await expect(standalone.redeem(secondUser, 'NO_TRIAL')).rejects.toMatchObject({ response: { code: 'BETA_DISABLED' } });
    expect(await one.query('SELECT * FROM canvas_beta_trials')).toEqual([]);
  });

  it('stores a partial survey and discards old answers even after the beta closes', async () => {
    await expect(beta.submitSurvey(firstUser, false, { role: 'design' })).resolves.toMatchObject({ surveyStatus: 'answered' });
    expect(await one.query('SELECT status, answers FROM canvas_beta_surveys')).toEqual([{ status: 'answered', answers: { role: 'design' } }]);
    await one.query(`UPDATE canvas_beta_surveys SET "submittedAt" = now() - interval '91 days'`);
    const disabled = new BetaService(one, new ConfigService({ BETA_ACCESS_ENABLED: 'false' }));
    await disabled.discardOldSurveyAnswers();
    expect(await one.query('SELECT status, answers FROM canvas_beta_surveys')).toEqual([{ status: 'answered', answers: null }]);
  });

  it('counts successful audio once and releases terminal failures without blocking end', async () => {
    const accepted = await jobs.accept(input(1), capacity);
    expect(accepted.status).toBe('queued');
    await expect(jobs.accept(input(1), capacity)).resolves.toMatchObject({ reason: 'duplicate_chunk', jobId: accepted.jobId });
    await expect(beta.status(firstUser)).resolves.toMatchObject({ remainingSeconds: 3596 });
    const claimed = await jobs.claim(2, 30000);
    await jobs.finish(claimed!);
    await expect(jobs.finish(claimed!)).resolves.toBe(false);
    await jobs.accept(input(2), capacity);
    const failing = await jobs.claim(2, 30000);
    await jobs.fail(failing!, 'test failure', undefined);
    await expect(beta.status(firstUser)).resolves.toMatchObject({ remainingSeconds: 3596 });
    await expect(jobs.progress(sessionId)).resolves.toEqual({ pending: 0, failed: 0 });
  });

  it('keeps old usage separate from the coupon and blocks an exhausted grant', async () => {
    await jobs.accept(input(1, 3_600_000), capacity);
    await jobs.finish((await jobs.claim(2, 30000))!);
    await expect(jobs.accept(input(2), capacity)).resolves.toMatchObject({ reason: 'beta_minutes_exhausted' });
    await create('NEW_TIME');
    await expect(beta.redeem(firstUser, 'NEW_TIME')).resolves.toMatchObject({ remainingSeconds: 36000 });
    await expect(jobs.accept(input(2), capacity)).resolves.toMatchObject({ status: 'queued' });
    await expect(beta.status(firstUser)).resolves.toMatchObject({ remainingSeconds: 35996 });
  });
});
