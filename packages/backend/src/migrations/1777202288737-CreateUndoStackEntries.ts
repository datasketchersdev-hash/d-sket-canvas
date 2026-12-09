import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * #1168 — DB-backed undo stack persistence (24h+ undo support)
 *
 * Creates the `undo_stack_entries` table used by UndoStackService for
 * dual-write alongside Redis and as a fallback after Redis TTL expiry.
 *
 * Design notes:
 *   - No FK constraints: canvas/user may be soft-deleted while undo rows
 *     must remain queryable.
 *   - `entryData` JSONB stores the full UndoOperationEntry so the row is
 *     self-contained (no join to canvas_operations at restore time).
 *   - `expiresAt` is indexed for efficient nightly cleanup cron.
 */
export class CreateUndoStackEntries1777202288737 implements MigrationInterface {
  name = 'CreateUndoStackEntries1777202288737';

  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS undo_stack_entries (
        id           UUID         PRIMARY KEY DEFAULT gen_random_uuid(),
        "canvasId"   UUID         NOT NULL,
        "userId"     UUID         NOT NULL,
        "stackType"  VARCHAR(4)   NOT NULL CHECK ("stackType" IN ('undo', 'redo')),
        "entryData"  JSONB        NOT NULL,
        "expiresAt"  TIMESTAMPTZ  NOT NULL,
        "createdAt"  TIMESTAMPTZ  NOT NULL DEFAULT NOW()
      )
    `);

    await queryRunner.query(`
      CREATE INDEX IF NOT EXISTS idx_use_canvas_user_type
        ON undo_stack_entries ("canvasId", "userId", "stackType")
    `);

    await queryRunner.query(`
      CREATE INDEX IF NOT EXISTS idx_use_expiresat
        ON undo_stack_entries ("expiresAt")
    `);
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP TABLE IF EXISTS undo_stack_entries`);
  }
}
