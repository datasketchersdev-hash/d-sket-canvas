import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * #1054: Add partial index on notifications.expiresAt for expiry-aware queries.
 *
 * Only rows where expiresAt IS NOT NULL are indexed, which:
 * - Keeps the index small (most notifications have no expiry)
 * - Speeds up DELETE / SELECT queries that filter by expiry time
 */
export class AddNotificationExpiresAtPartialIndex1775950000000 implements MigrationInterface {
  name = 'AddNotificationExpiresAtPartialIndex1775950000000';
  transaction = false;

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE INDEX CONCURRENTLY IF NOT EXISTS "IDX_notifications_expires_at_partial"
      ON "notifications" ("expiresAt")
      WHERE "expiresAt" IS NOT NULL
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      DROP INDEX CONCURRENTLY IF EXISTS "IDX_notifications_expires_at_partial"
    `);
  }
}
