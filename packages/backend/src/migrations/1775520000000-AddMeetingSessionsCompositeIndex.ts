import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Add composite index on meeting_sessions(canvasId, status).
 *
 * Speeds up two hot paths in startSession():
 *   1. cleanupStaleSessions — UPDATE WHERE canvasId=? AND status IN ('active','paused')
 *   2. duplicate check     — SELECT WHERE canvasId=? AND status IN ('active','paused')
 *
 * Previously only single-column indexes existed (canvasId, status separately).
 * The composite index lets Postgres satisfy both filters with one index scan.
 */
export class AddMeetingSessionsCompositeIndex1775520000000 implements MigrationInterface {
  name = 'AddMeetingSessionsCompositeIndex1775520000000';
  transaction = false;

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `CREATE INDEX CONCURRENTLY IF NOT EXISTS "IDX_meeting_sessions_canvasId_status"
         ON "meeting_sessions" ("canvasId", "status")`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `DROP INDEX CONCURRENTLY IF EXISTS "IDX_meeting_sessions_canvasId_status"`,
    );
  }
}
