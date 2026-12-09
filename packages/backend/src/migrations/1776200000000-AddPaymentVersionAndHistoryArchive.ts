import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * #1150 — Payment race-safe + history append-only + archive
 *
 * Changes:
 *   1. ADD COLUMN payments.version INT NOT NULL DEFAULT 1
 *      → TypeORM @VersionColumn() for optimistic locking
 *
 *   2. CREATE TABLE payment_history_archive
 *      → Compliance-grade permanent storage for old metadata.history[] entries
 *         (90-day age or >50-entry cap per payment). NEVER PURGED.
 *
 * Note: metadata.history[] lives in the existing payments.metadata JSONB column —
 * no schema change needed for the append-only history itself.
 */
export class AddPaymentVersionAndHistoryArchive1776200000000 implements MigrationInterface {
  name = 'AddPaymentVersionAndHistoryArchive1776200000000';

  async up(queryRunner: QueryRunner): Promise<void> {
    // ── 1. Add version column for optimistic locking ──────────────────────────
    await queryRunner.query(`
      ALTER TABLE payments
        ADD COLUMN IF NOT EXISTS version INTEGER NOT NULL DEFAULT 1
    `);

    // ── 2. Create payment_history_archive table ───────────────────────────────
    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS payment_history_archive (
        id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        "paymentId"     UUID NOT NULL,
        "userId"        UUID NOT NULL,
        "eventAt"       TIMESTAMPTZ NOT NULL,
        entry           JSONB NOT NULL,
        "archiveReason" VARCHAR(10) NOT NULL CHECK ("archiveReason" IN ('age', 'cap')),
        "archivedAt"    TIMESTAMPTZ NOT NULL DEFAULT NOW()
      )
    `);

    await queryRunner.query(`
      CREATE INDEX IF NOT EXISTS idx_pha_payment_archived
        ON payment_history_archive ("paymentId", "archivedAt")
    `);
    await queryRunner.query(`
      CREATE INDEX IF NOT EXISTS idx_pha_payment_eventat
        ON payment_history_archive ("paymentId", "eventAt")
    `);
    await queryRunner.query(`
      CREATE INDEX IF NOT EXISTS idx_pha_archivedat
        ON payment_history_archive ("archivedAt")
    `);

    // ── 3. SQL helper function: compress_payment_history ─────────────────────
    // Moves entries from metadata.history[] to payment_history_archive when:
    //   - entry.at < NOW() - INTERVAL p_age_interval  (age-based)
    //   - entry position > p_max_entries               (cap-based)
    // Returns total rows inserted into archive.
    await queryRunner.query(`
      CREATE OR REPLACE FUNCTION compress_payment_history(
        p_max_entries  INT     DEFAULT 50,
        p_age_interval INTERVAL DEFAULT '90 days'
      ) RETURNS INT AS $$
      DECLARE
        r           RECORD;
        entry       JSONB;
        entries     JSONB;
        keep        JSONB;
        archive_rec JSONB;
        archived    INT := 0;
        i           INT;
        total       INT;
        entry_at    TIMESTAMPTZ;
        age_cutoff  TIMESTAMPTZ := NOW() - p_age_interval;
        reason      VARCHAR(10);
      BEGIN
        FOR r IN
          SELECT id, "userId", metadata
          FROM   payments
          WHERE  metadata->'history' IS NOT NULL
            AND  jsonb_array_length(metadata->'history') > 0
        LOOP
          entries := r.metadata->'history';
          total   := jsonb_array_length(entries);
          keep    := '[]'::jsonb;

          FOR i IN 0 .. total - 1 LOOP
            entry    := entries->i;
            entry_at := (entry->>'at')::TIMESTAMPTZ;
            reason   := NULL;

            -- Age check: too old?
            IF entry_at < age_cutoff THEN
              reason := 'age';
            -- Cap check: beyond the last p_max_entries entries?
            ELSIF (total - i) > p_max_entries THEN
              reason := 'cap';
            END IF;

            IF reason IS NOT NULL THEN
              -- Move to archive
              INSERT INTO payment_history_archive
                (id, "paymentId", "userId", "eventAt", entry, "archiveReason", "archivedAt")
              VALUES (
                gen_random_uuid(),
                r.id,
                r."userId",
                entry_at,
                entry,
                reason,
                NOW()
              );
              archived := archived + 1;
            ELSE
              keep := keep || jsonb_build_array(entry);
            END IF;
          END LOOP;

          -- Write back the surviving entries
          IF archived > 0 THEN
            UPDATE payments
            SET    metadata = jsonb_set(metadata, '{history}', keep)
            WHERE  id = r.id;
          END IF;
        END LOOP;

        RETURN archived;
      END;
      $$ LANGUAGE plpgsql;
    `);
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP FUNCTION IF EXISTS compress_payment_history`);
    await queryRunner.query(`DROP TABLE IF EXISTS payment_history_archive`);
    await queryRunner.query(`ALTER TABLE payments DROP COLUMN IF EXISTS version`);
  }
}
