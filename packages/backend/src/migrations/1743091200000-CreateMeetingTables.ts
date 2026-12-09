import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Migration: Create Meeting Tables (MVP Week 1)
 *
 * Creates:
 * - meeting_sessions: Session lifecycle, host, canvas ref, credits
 * - meeting_transcripts: STT segments per session
 *
 * Indexes:
 * - meeting_sessions: canvasId, hostUserId, status
 * - meeting_transcripts: sessionId
 *
 * Foreign Keys (CASCADE DELETE):
 * - meeting_sessions.canvasId → canvases(id)
 * - meeting_sessions.hostUserId → users(id)
 * - meeting_transcripts.sessionId → meeting_sessions(id)
 */
export class CreateMeetingTables1743091200000 implements MigrationInterface {
  name = 'CreateMeetingTables1743091200000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    // Create meeting_status enum
    await queryRunner.query(`
      CREATE TYPE "meeting_status_enum" AS ENUM ('waiting', 'active', 'paused', 'ended')
    `);

    // Create meeting_sessions table
    await queryRunner.query(`
      CREATE TABLE "meeting_sessions" (
        "id" uuid NOT NULL DEFAULT uuid_generate_v4(),
        "canvasId" uuid NOT NULL,
        "hostUserId" uuid NOT NULL,
        "title" varchar(255) NOT NULL,
        "status" "meeting_status_enum" NOT NULL DEFAULT 'waiting',
        "language" varchar(10) NOT NULL DEFAULT 'ko',
        "options" jsonb NOT NULL DEFAULT '{"transcriptEnabled":true,"summaryEnabled":true}',
        "startedAt" TIMESTAMP WITH TIME ZONE,
        "endedAt" TIMESTAMP WITH TIME ZONE,
        "totalDurationSeconds" integer NOT NULL DEFAULT 0,
        "creditsUsed" integer NOT NULL DEFAULT 0,
        "createdAt" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        "updatedAt" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        CONSTRAINT "PK_meeting_sessions" PRIMARY KEY ("id")
      )
    `);

    // Create indexes for meeting_sessions
    await queryRunner.query(`
      CREATE INDEX "IDX_meeting_sessions_canvasId"
        ON "meeting_sessions" ("canvasId")
    `);

    await queryRunner.query(`
      CREATE INDEX "IDX_meeting_sessions_hostUserId"
        ON "meeting_sessions" ("hostUserId")
    `);

    await queryRunner.query(`
      CREATE INDEX "IDX_meeting_sessions_status"
        ON "meeting_sessions" ("status")
    `);

    // Foreign keys for meeting_sessions
    await queryRunner.query(`
      ALTER TABLE "meeting_sessions"
        ADD CONSTRAINT "FK_meeting_sessions_canvasId"
        FOREIGN KEY ("canvasId")
        REFERENCES "canvases" ("id")
        ON DELETE CASCADE
    `);

    await queryRunner.query(`
      ALTER TABLE "meeting_sessions"
        ADD CONSTRAINT "FK_meeting_sessions_hostUserId"
        FOREIGN KEY ("hostUserId")
        REFERENCES "users" ("id")
        ON DELETE CASCADE
    `);

    // Create meeting_transcripts table
    await queryRunner.query(`
      CREATE TABLE "meeting_transcripts" (
        "id" uuid NOT NULL DEFAULT uuid_generate_v4(),
        "sessionId" uuid NOT NULL,
        "speakerId" varchar(255),
        "speakerName" varchar(100),
        "speakerColor" varchar(20),
        "text" text NOT NULL,
        "startMs" integer NOT NULL,
        "endMs" integer NOT NULL,
        "confidence" float NOT NULL DEFAULT 0,
        "isStructured" boolean NOT NULL DEFAULT false,
        "createdAt" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        CONSTRAINT "PK_meeting_transcripts" PRIMARY KEY ("id")
      )
    `);

    // Create index for meeting_transcripts
    await queryRunner.query(`
      CREATE INDEX "IDX_meeting_transcripts_sessionId"
        ON "meeting_transcripts" ("sessionId")
    `);

    // Foreign key for meeting_transcripts
    await queryRunner.query(`
      ALTER TABLE "meeting_transcripts"
        ADD CONSTRAINT "FK_meeting_transcripts_sessionId"
        FOREIGN KEY ("sessionId")
        REFERENCES "meeting_sessions" ("id")
        ON DELETE CASCADE
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    // Drop foreign keys first
    await queryRunner.query(`
      ALTER TABLE "meeting_transcripts"
        DROP CONSTRAINT "FK_meeting_transcripts_sessionId"
    `);

    await queryRunner.query(`
      ALTER TABLE "meeting_sessions"
        DROP CONSTRAINT "FK_meeting_sessions_hostUserId"
    `);

    await queryRunner.query(`
      ALTER TABLE "meeting_sessions"
        DROP CONSTRAINT "FK_meeting_sessions_canvasId"
    `);

    // Drop indexes
    await queryRunner.query(`DROP INDEX "IDX_meeting_transcripts_sessionId"`);
    await queryRunner.query(`DROP INDEX "IDX_meeting_sessions_status"`);
    await queryRunner.query(`DROP INDEX "IDX_meeting_sessions_hostUserId"`);
    await queryRunner.query(`DROP INDEX "IDX_meeting_sessions_canvasId"`);

    // Drop tables
    await queryRunner.query(`DROP TABLE "meeting_transcripts"`);
    await queryRunner.query(`DROP TABLE "meeting_sessions"`);

    // Drop enum
    await queryRunner.query(`DROP TYPE "meeting_status_enum"`);
  }
}
