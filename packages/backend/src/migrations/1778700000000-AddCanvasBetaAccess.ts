import type { MigrationInterface, QueryRunner } from 'typeorm';

export class AddCanvasBetaAccess1778700000000 implements MigrationInterface {
  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE canvas_beta_trials (
        "userId" uuid PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
        "grantedAt" timestamptz NOT NULL DEFAULT now()
      );
      CREATE TABLE canvas_beta_coupons (
        code varchar(32) PRIMARY KEY,
        campaign varchar(64) NOT NULL,
        "expiresAt" timestamptz NOT NULL,
        "maxClaims" integer NOT NULL CHECK ("maxClaims" > 0),
        enabled boolean NOT NULL DEFAULT true
      );
      CREATE TABLE canvas_beta_redemptions (
        "userId" uuid PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
        code varchar(32) NOT NULL REFERENCES canvas_beta_coupons(code),
        "redeemedAt" timestamptz NOT NULL DEFAULT now()
      );
      CREATE INDEX "IDX_canvas_beta_redemptions_code" ON canvas_beta_redemptions(code);
      CREATE TABLE canvas_beta_surveys (
        "userId" uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        version smallint NOT NULL,
        status varchar(8) NOT NULL CHECK (status IN ('answered', 'skipped')),
        answers jsonb,
        "submittedAt" timestamptz NOT NULL DEFAULT now(),
        PRIMARY KEY ("userId", version)
      );
      CREATE TABLE canvas_beta_audio_usage (
        "jobId" uuid PRIMARY KEY,
        "userId" uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        kind varchar(8) NOT NULL CHECK (kind IN ('standard', 'coupon')),
        "durationMs" integer NOT NULL CHECK ("durationMs" > 0),
        status varchar(8) NOT NULL CHECK (status IN ('held', 'charged', 'released'))
      );
      CREATE INDEX "IDX_canvas_beta_audio_usage_budget" ON canvas_beta_audio_usage("userId", kind, status);
      CREATE INDEX "IDX_meeting_audio_jobs_live_source" ON meeting_audio_jobs("sessionId", "createdAt" DESC);
    `);
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      DROP INDEX "IDX_meeting_audio_jobs_live_source";
      DROP TABLE canvas_beta_audio_usage;
      DROP TABLE canvas_beta_surveys;
      DROP TABLE canvas_beta_redemptions;
      DROP TABLE canvas_beta_coupons;
      DROP TABLE canvas_beta_trials;
    `);
  }
}
