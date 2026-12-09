import type { MigrationInterface, QueryRunner } from 'typeorm';

export class AddMeetingAgendaDiagram1778500000000 implements MigrationInterface {
  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query('ALTER TABLE "meeting_sessions" ADD COLUMN IF NOT EXISTS "agendaDiagram" jsonb');
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query('ALTER TABLE "meeting_sessions" DROP COLUMN IF EXISTS "agendaDiagram"');
  }
}
