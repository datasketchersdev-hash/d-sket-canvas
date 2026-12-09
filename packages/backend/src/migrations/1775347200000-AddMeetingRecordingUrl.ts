import { MigrationInterface, QueryRunner } from 'typeorm';

export class AddMeetingRecordingUrl1775347200000 implements MigrationInterface {
  name = 'AddMeetingRecordingUrl1775347200000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "meeting_sessions"
         ADD COLUMN IF NOT EXISTS "recordingUrl" character varying(512)`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "meeting_sessions" DROP COLUMN IF EXISTS "recordingUrl"`);
  }
}
