import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * #1046/#1053: Create meeting_structuring_events table.
 *
 * Persists each AI structuring run result so:
 * - FE can reload prior structuring state on reconnect
 * - BE pipeline auto-saves every structuring output
 *
 * Schema:
 *   id          uuid PK
 *   sessionId   uuid FK → meeting_sessions (CASCADE DELETE)
 *   runIndex    int   — 0-based index within session
 *   result      jsonb — StructuringResult payload
 *   createdAt   timestamptz
 */
export class CreateMeetingStructuringEvents1776000000000 implements MigrationInterface {
  name = 'CreateMeetingStructuringEvents1776000000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE "meeting_structuring_events" (
        "id"          uuid                     NOT NULL DEFAULT uuid_generate_v4(),
        "sessionId"   uuid                     NOT NULL,
        "runIndex"    integer                  NOT NULL,
        "result"      jsonb                    NOT NULL,
        "createdAt"   TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT NOW(),
        CONSTRAINT "PK_meeting_structuring_events" PRIMARY KEY ("id"),
        CONSTRAINT "FK_meeting_structuring_events_session"
          FOREIGN KEY ("sessionId")
          REFERENCES "meeting_sessions" ("id")
          ON DELETE CASCADE
      )
    `);

    await queryRunner.query(`
      CREATE INDEX "IDX_meeting_structuring_events_sessionId"
        ON "meeting_structuring_events" ("sessionId")
    `);

    await queryRunner.query(`
      CREATE INDEX "IDX_meeting_structuring_events_session_run"
        ON "meeting_structuring_events" ("sessionId", "runIndex")
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP TABLE IF EXISTS "meeting_structuring_events"`);
  }
}
