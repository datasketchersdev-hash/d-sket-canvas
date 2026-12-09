import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * #104: Add diagram_snapshot JSONB column to meeting_sessions.
 * Stores canvas nodes/edges at the time the meeting ended.
 */
export class AddMeetingDiagramSnapshot1743350400000 implements MigrationInterface {
  name = 'AddMeetingDiagramSnapshot1743350400000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE "meeting_sessions"
      ADD COLUMN "diagramSnapshot" jsonb
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE "meeting_sessions" DROP COLUMN IF EXISTS "diagramSnapshot"
    `);
  }
}
