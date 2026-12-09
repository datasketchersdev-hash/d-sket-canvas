import {
  BadRequestException, ConflictException, ForbiddenException, HttpException, Injectable, NotFoundException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Cron, CronExpression } from '@nestjs/schedule';
import { DataSource, EntityManager } from 'typeorm';
import { withAdvisoryLock } from '../../common/db/advisory-lock';
import type { BetaSurveyAnswers, CreateBetaCouponDto } from './beta.dto';
import {
  BETA_AUDIO_LIMIT_MS,
  BETA_PASS_VALIDITY_DAYS,
  isBetaAccessEnabled,
} from './beta-access-policy';

const SURVEY_LIMIT = '2160 hours';
const SURVEY_VERSION = 1;
const COUPON_PATTERN = /^[A-Z0-9][A-Z0-9_-]{3,31}$/;
type BetaKind = keyof typeof BETA_AUDIO_LIMIT_MS;
type SurveyStatus = 'pending' | 'answered' | 'skipped' | 'ineligible';
type Entitlement = { kind: BetaKind; expiresAt: Date; availableMs: number; active: boolean };

export interface BetaStatus {
  enabled: boolean;
  kind: BetaKind | null;
  totalSeconds: number;
  remainingSeconds: number;
  expiresAt: string | null;
  couponRedeemed: boolean;
  surveyStatus: SurveyStatus;
}

@Injectable()
export class BetaService {
  constructor(private readonly db: DataSource, private readonly config: ConfigService) {}

  get enabled(): boolean {
    return isBetaAccessEnabled(this.config);
  }

  private get standaloneSurveyEnabled(): boolean {
    return this.config.get('BETA_SURVEY_ENABLED') === 'true';
  }

  async status(userId: string): Promise<BetaStatus> {
    if (!this.enabled) {
      return {
        enabled: false, kind: null, totalSeconds: 0, remainingSeconds: 0,
        expiresAt: null, couponRedeemed: false, surveyStatus: await this.surveyStatus(userId),
      };
    }
    const [{ kind, expiresAt, availableMs }, surveyStatus] = await Promise.all([
      this.entitlement(this.db.manager, userId),
      this.surveyStatus(userId),
    ]);
    return {
      enabled: true,
      kind,
      totalSeconds: BETA_AUDIO_LIMIT_MS[kind] / 1000,
      remainingSeconds: Math.ceil(availableMs / 1000),
      expiresAt: expiresAt.toISOString(),
      couponRedeemed: kind === 'coupon',
      surveyStatus,
    };
  }

  async redeem(userId: string, rawCode: string): Promise<BetaStatus> {
    this.requireEnabled();
    const code = rawCode.trim().toUpperCase();
    if (!COUPON_PATTERN.test(code)) {
      throw new BadRequestException({ code: 'BETA_COUPON_INVALID', message: 'Invalid coupon code' });
    }
    await this.db.transaction(manager => withAdvisoryLock(manager, this.accountLock(userId), async () => {
      const [previous] = await manager.query<{ code: string }[]>(
        'SELECT code FROM canvas_beta_redemptions WHERE "userId" = $1', [userId],
      );
      if (previous?.code === code) return;
      if (previous) throw new ConflictException({ code: 'BETA_COUPON_USED', message: 'This account already redeemed a coupon' });

      const [coupon] = await manager.query<{ enabled: boolean; active: boolean; maxClaims: number }[]>(`
        SELECT enabled, "expiresAt" > now() AS active, "maxClaims"
        FROM canvas_beta_coupons WHERE code = $1 FOR UPDATE
      `, [code]);
      if (!coupon?.enabled) throw new NotFoundException({ code: 'BETA_COUPON_INVALID', message: 'Invalid coupon code' });
      if (!coupon.active) throw new BadRequestException({ code: 'BETA_COUPON_EXPIRED', message: 'Coupon has expired' });
      const [usage] = await manager.query<{ count: number }[]>(
        'SELECT COUNT(*)::int AS count FROM canvas_beta_redemptions WHERE code = $1', [code],
      );
      if (!usage || usage.count >= coupon.maxClaims) {
        throw new ConflictException({ code: 'BETA_COUPON_EXHAUSTED', message: 'Coupon usage limit reached' });
      }
      await this.ensureTrial(manager, userId);
      await manager.query('INSERT INTO canvas_beta_redemptions ("userId", code) VALUES ($1, $2)', [userId, code]);
    }));
    return this.status(userId);
  }

  async submitSurvey(userId: string, skipped: boolean, answers?: BetaSurveyAnswers): Promise<BetaStatus> {
    if (!this.standaloneSurveyEnabled) this.requireEnabled();
    const status = await this.surveyStatus(userId);
    if (status === 'ineligible') throw new ForbiddenException('This account is not eligible for the beta survey');
    if (!skipped && !Object.keys(answers ?? {}).length) throw new BadRequestException('Select an answer or skip');
    await this.db.query(`
      INSERT INTO canvas_beta_surveys ("userId", version, status, answers)
      VALUES ($1, $2, $3, $4::jsonb) ON CONFLICT ("userId", version) DO NOTHING
    `, [userId, SURVEY_VERSION, skipped ? 'skipped' : 'answered', skipped ? null : JSON.stringify(answers)]);
    return this.status(userId);
  }

  async createCoupon(dto: CreateBetaCouponDto): Promise<{ code: string; campaign: string }> {
    this.requireEnabled();
    if (Date.parse(dto.expiresAt) <= Date.now()) throw new BadRequestException('Coupon expiry must be in the future');
    const [created] = await this.db.query<{ code: string; campaign: string }[]>(`
      INSERT INTO canvas_beta_coupons (code, campaign, "expiresAt", "maxClaims")
      VALUES ($1, $2, $3, $4) ON CONFLICT (code) DO NOTHING RETURNING code, campaign
    `, [dto.code, dto.campaign, dto.expiresAt, dto.maxClaims]);
    if (!created) throw new ConflictException('Coupon code already exists');
    return created;
  }

  async disableCoupon(code: string): Promise<void> {
    this.requireEnabled();
    await this.db.query('UPDATE canvas_beta_coupons SET enabled = false WHERE code = $1', [code.trim().toUpperCase()]);
  }

  async report() {
    if (!this.standaloneSurveyEnabled) this.requireEnabled();
    const [campaigns, survey, profiles] = await Promise.all([
      this.db.query<Array<{ campaign: string; redeemed: number; newAccounts: number }>>(`
        SELECT c.campaign, COUNT(r."userId")::int AS redeemed,
               COUNT(r."userId") FILTER (WHERE u."createdAt" >= $1::timestamptz)::int AS "newAccounts"
        FROM canvas_beta_coupons c LEFT JOIN canvas_beta_redemptions r ON r.code = c.code
        LEFT JOIN users u ON u.id = r."userId"
        GROUP BY c.campaign ORDER BY c.campaign
      `, [this.launchTime()]),
      this.db.query<Array<{ status: string; count: number }>>(`
        SELECT status, count(*)::int AS count FROM canvas_beta_surveys WHERE version = $1 GROUP BY status
      `, [SURVEY_VERSION]),
      this.db.query<Array<{ question: string; answer: string; count: number }>>(`
        SELECT a.key AS question, a.value AS answer, count(*)::int AS count
        FROM canvas_beta_surveys s CROSS JOIN LATERAL jsonb_each_text(s.answers) a
        WHERE s.version = $1 GROUP BY a.key, a.value ORDER BY a.key, a.value
      `, [SURVEY_VERSION]),
    ]);
    return { campaigns, survey: Object.fromEntries(survey.map(({ status, count }) => [status, count])), profiles };
  }

  @Cron(CronExpression.EVERY_DAY_AT_3AM, { name: 'beta-survey-answer-retention', waitForCompletion: true })
  async discardOldSurveyAnswers(): Promise<void> {
    const [table] = await this.db.query<Array<{ present: boolean }>>(
      "SELECT to_regclass('canvas_beta_surveys') IS NOT NULL AS present",
    );
    if (!table?.present) return;
    await this.db.query('UPDATE canvas_beta_surveys SET answers = NULL WHERE answers IS NOT NULL AND "submittedAt" < now() - $1::interval', [SURVEY_LIMIT]);
  }

  async assertCanStartMeeting(manager: EntityManager, userId: string, liveAgenda: boolean, resumedSessionId?: string): Promise<void> {
    if (!this.enabled) return;
    await manager.query("SELECT pg_advisory_xact_lock(hashtext('canvas-beta:meeting-start'))");
    const entitlement = await this.entitlement(manager, userId);
    if (!entitlement.active || entitlement.availableMs <= 0) {
      throw new ForbiddenException({ code: 'BETA_MINUTES_EXHAUSTED', message: 'No beta transcription time remains' });
    }
    const [meetings] = await manager.query<Array<{ owned: number; live: number }>>(`
      SELECT count(*) FILTER (WHERE "hostUserId" = $1)::int AS owned,
             count(*) FILTER (WHERE options->>'transcriptEnabled' IS DISTINCT FROM 'false')::int AS live
        FROM meeting_sessions WHERE status IN ('active', 'paused')
         AND "createdAt" >= now() - interval '60 minutes'
         AND ($2::uuid IS NULL OR id <> $2)
    `, [userId, resumedSessionId ?? null]);
    if (meetings?.owned) throw new ConflictException({ code: 'BETA_MEETING_ACTIVE', message: 'End your current meeting before starting another' });
    if (liveAgenda && (!meetings || meetings.live > 0)) {
      throw new ConflictException({ code: 'BETA_LIVE_CAPACITY', message: 'Live agenda is currently in use. Please try again shortly.' });
    }
  }

  async reserveAudio(manager: EntityManager, userId: string, durationMs: number): Promise<BetaKind | null> {
    // A single owner lock is shared with redemption, so the active grant cannot change mid-admission.
    return withAdvisoryLock(manager, this.accountLock(userId), async () => {
      const current = await this.entitlement(manager, userId);
      return current.active && current.availableMs >= durationMs ? current.kind : null;
    });
  }

  private async ensureTrial(manager: EntityManager, userId: string): Promise<void> {
    await manager.query(`
      INSERT INTO canvas_beta_trials ("userId", "grantedAt")
      SELECT id, CASE WHEN "createdAt" >= $2::timestamptz THEN "createdAt" ELSE now() END
      FROM users WHERE id = $1 ON CONFLICT DO NOTHING
    `, [userId, this.launchTime()]);
  }

  private async entitlement(manager: EntityManager, userId: string): Promise<Entitlement> {
    await this.ensureTrial(manager, userId);
    const [grant] = await manager.query<Array<{ redeemed: boolean; expiresAt: Date; active: boolean; usedMs: number }>>(`
      SELECT r."redeemedAt" IS NOT NULL AS redeemed,
             COALESCE(r."redeemedAt", t."grantedAt") + $2 * interval '24 hours' AS "expiresAt",
             COALESCE(r."redeemedAt", t."grantedAt") + $2 * interval '24 hours' > now() AS active,
             (SELECT COALESCE(sum(u."durationMs"), 0)::int FROM canvas_beta_audio_usage u
               WHERE u."userId" = t."userId" AND u.status IN ('held', 'charged')
                 AND u.kind = CASE WHEN r."redeemedAt" IS NULL THEN 'standard' ELSE 'coupon' END) AS "usedMs"
        FROM canvas_beta_trials t LEFT JOIN canvas_beta_redemptions r ON r."userId" = t."userId"
       WHERE t."userId" = $1
    `, [userId, BETA_PASS_VALIDITY_DAYS]);
    if (!grant) throw new NotFoundException('Beta entitlement not found');
    const kind = grant.redeemed ? 'coupon' : 'standard';
    return {
      kind,
      expiresAt: grant.expiresAt,
      availableMs: grant.active ? Math.max(0, BETA_AUDIO_LIMIT_MS[kind] - grant.usedMs) : 0,
      active: grant.active,
    };
  }

  private async surveyStatus(userId: string): Promise<SurveyStatus> {
    const standalone = this.standaloneSurveyEnabled;
    const launch = standalone
      ? this.configuredDate('BETA_SURVEY_STARTED_AT')
      : this.enabled ? this.launchTime() : null;
    if (!launch) return 'ineligible';
    const [user] = await this.db.query<Array<{ eligible: boolean; status: 'answered' | 'skipped' | null }>>(`
      SELECT ($4::boolean OR u.provider = 'google') AND u."createdAt" >= $2::timestamptz AS eligible, s.status
        FROM users u LEFT JOIN canvas_beta_surveys s ON s."userId" = u.id AND s.version = $3 WHERE u.id = $1
    `, [userId, launch, SURVEY_VERSION, standalone]);
    return user?.eligible ? user.status ?? 'pending' : 'ineligible';
  }

  private launchTime(): string | null {
    return this.configuredDate('BETA_STARTED_AT');
  }

  private configuredDate(key: 'BETA_STARTED_AT' | 'BETA_SURVEY_STARTED_AT'): string | null {
    const launch = this.config.get<string>(key);
    return launch && Number.isFinite(Date.parse(launch)) ? launch : null;
  }

  private requireEnabled(): void {
    if (!this.enabled) throw new HttpException({ code: 'BETA_DISABLED', message: 'Beta access is disabled' }, 404);
  }

  private accountLock(userId: string): string {
    return `canvas-beta:account:${userId}`;
  }
}
