import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * #968: Add summary JSONB column to meeting_sessions
 */
export class AddMeetingSessionSummary1775900000000 implements MigrationInterface {
  name = 'AddMeetingSessionSummary1775900000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "meeting_sessions" ADD COLUMN IF NOT EXISTS "summary" JSONB`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "meeting_sessions" DROP COLUMN IF EXISTS "summary"`);
  }
}
