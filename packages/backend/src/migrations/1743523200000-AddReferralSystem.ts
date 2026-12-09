import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * #136: Referral credit system
 *
 * 1. Adds referral_code (unique, nullable) and referred_by (nullable) to users.
 * 2. Creates referrals table — one row per (referrer, referee) pair.
 *    referee_id is UNIQUE so each new user can only be referred once.
 */
export class AddReferralSystem1743523200000 implements MigrationInterface {
  name = 'AddReferralSystem1743523200000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    // Add referral columns to users
    await queryRunner.query(`
      ALTER TABLE "users"
        ADD COLUMN IF NOT EXISTS "referralCode" VARCHAR(20) UNIQUE,
        ADD COLUMN IF NOT EXISTS "referredBy"   VARCHAR(20)
    `);

    // Create referrals table
    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "referrals" (
        "id"               UUID         PRIMARY KEY DEFAULT gen_random_uuid(),
        "referrer_id"      UUID         NOT NULL REFERENCES "users"("id") ON DELETE CASCADE,
        "referee_id"       UUID         NOT NULL UNIQUE REFERENCES "users"("id") ON DELETE CASCADE,
        "referral_code"    VARCHAR(20)  NOT NULL,
        "referrer_credits" INT          NOT NULL DEFAULT 50,
        "referee_credits"  INT          NOT NULL DEFAULT 50,
        "credited"         BOOLEAN      NOT NULL DEFAULT FALSE,
        "created_at"       TIMESTAMPTZ  NOT NULL DEFAULT NOW(),
        "updated_at"       TIMESTAMPTZ  NOT NULL DEFAULT NOW()
      )
    `);

    await queryRunner.query(`
      CREATE INDEX IF NOT EXISTS "idx_referrals_referrer_id" ON "referrals"("referrer_id")
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP TABLE IF EXISTS "referrals"`);
    await queryRunner.query(`ALTER TABLE "users" DROP COLUMN IF EXISTS "referredBy"`);
    await queryRunner.query(`ALTER TABLE "users" DROP COLUMN IF EXISTS "referralCode"`);
  }
}
