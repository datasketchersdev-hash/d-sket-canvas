import type { MigrationInterface, QueryRunner } from 'typeorm';

export class AddMeetingClosingLease1778600000000 implements MigrationInterface {
  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE "meeting_sessions"
        ADD COLUMN IF NOT EXISTS "closingToken" uuid,
        ADD COLUMN IF NOT EXISTS "closingLeaseUntil" timestamptz
    `);
    await queryRunner.query(`
      CREATE INDEX IF NOT EXISTS "IDX_meeting_sessions_closing_lease"
        ON "meeting_sessions" ("closingLeaseUntil", id) WHERE "closingToken" IS NOT NULL
    `);
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query('DROP INDEX IF EXISTS "IDX_meeting_sessions_closing_lease"');
    await queryRunner.query(`
      ALTER TABLE "meeting_sessions"
        DROP COLUMN IF EXISTS "closingToken",
        DROP COLUMN IF EXISTS "closingLeaseUntil"
    `);
  }
}
