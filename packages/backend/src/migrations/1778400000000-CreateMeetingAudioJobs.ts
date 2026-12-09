import { MigrationInterface, QueryRunner } from 'typeorm';

export class CreateMeetingAudioJobs1778400000000 implements MigrationInterface {
  name = 'CreateMeetingAudioJobs1778400000000';

  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE "meeting_audio_jobs" (
        "id" uuid PRIMARY KEY,
        "sessionId" uuid NOT NULL,
        "userId" uuid NOT NULL,
        "sourceId" varchar(128) NOT NULL DEFAULT '',
        "chunkSeq" bigint,
        "queueOrder" bigserial NOT NULL,
        "language" varchar(35) NOT NULL,
        "meta" jsonb NOT NULL,
        "audioBuffer" bytea,
        "audioBytes" integer NOT NULL,
        "status" varchar(12) NOT NULL,
        "attempts" integer NOT NULL DEFAULT 0,
        "nextAttemptAt" timestamptz NOT NULL,
        "leaseToken" uuid,
        "leaseUntil" timestamptz,
        "outcome" jsonb,
        "lastError" text,
        "createdAt" timestamptz NOT NULL DEFAULT now(),
        CONSTRAINT "FK_meeting_audio_jobs_session" FOREIGN KEY ("sessionId")
          REFERENCES "meeting_sessions" ("id") ON DELETE CASCADE,
        CONSTRAINT "CHK_meeting_audio_jobs_status"
          CHECK ("status" IN ('queued', 'processing', 'done', 'failed'))
      )
    `);
    await queryRunner.query(`
      CREATE UNIQUE INDEX "UQ_meeting_audio_jobs_source_seq" ON "meeting_audio_jobs"
        ("sessionId", "userId", "sourceId", "chunkSeq")
    `);
    await queryRunner.query(`
      CREATE INDEX "IDX_meeting_audio_jobs_room_pending" ON "meeting_audio_jobs" ("sessionId", "queueOrder")
        WHERE "status" IN ('queued', 'processing')
    `);
    await queryRunner.query(`
      CREATE INDEX "IDX_meeting_audio_jobs_status_due" ON "meeting_audio_jobs" ("status", "nextAttemptAt", "queueOrder")
        WHERE "status" <> 'done'
    `);
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query('DROP TABLE "meeting_audio_jobs"');
  }
}
