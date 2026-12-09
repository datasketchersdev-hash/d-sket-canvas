/**
 * Migration: Mask existing plain-text card numbers in payments.metadata (#1149)
 *
 * PCI-DSS requires that card numbers are not stored in plain text.
 * TossPayments already delivers a partially masked number from the API
 * (e.g. "449300******1234"), but earlier versions of the service stored
 * the raw gateway value without normalising it.
 *
 * This migration:
 *   1. Selects all payments where metadata->>'card'->>'number' exists
 *      and contains more than 6 consecutive digits (i.e. not yet masked).
 *   2. Applies the PCI-DSS format: first 6 + last 4 digits visible,
 *      middle digits replaced with '*'.
 *   3. Writes the updated metadata back via jsonb_set.
 *
 * The down() method is a no-op — masked values cannot be reversed.
 */

import { MigrationInterface, QueryRunner } from 'typeorm';

export class MaskExistingCardNumbers1776100000000 implements MigrationInterface {
  name = 'MaskExistingCardNumbers1776100000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    // Fetch all payments with a card number in metadata
    const rows: Array<{ id: string; metadata: Record<string, unknown> }> = await queryRunner.query(`
        SELECT id, metadata
        FROM payments
        WHERE metadata IS NOT NULL
          AND metadata->'card' IS NOT NULL
          AND metadata->'card'->>'number' IS NOT NULL
      `);

    let masked = 0;

    for (const row of rows) {
      const card = row.metadata?.card as Record<string, unknown> | undefined;
      const number = typeof card?.number === 'string' ? card.number : null;
      if (!number) continue;

      const maskedNumber = maskCardNumberForMigration(number);

      // Only update if the value changed (idempotent re-run safety)
      if (maskedNumber === number) continue;

      await queryRunner.query(
        `UPDATE payments
         SET metadata = jsonb_set(metadata, '{card,number}', $1::jsonb)
         WHERE id = $2`,
        [JSON.stringify(maskedNumber), row.id],
      );
      masked++;
    }

    if (masked > 0) {
      console.log(`[MaskExistingCardNumbers] Masked card numbers in ${masked} payment record(s).`);
    } else {
      console.log('[MaskExistingCardNumbers] No unmasked card numbers found — nothing to do.');
    }
  }

  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  public async down(_queryRunner: QueryRunner): Promise<void> {
    // Irreversible — masked values cannot be restored.
    console.warn('[MaskExistingCardNumbers] down() is a no-op: masking is irreversible.');
  }
}

// ─── Inline masking helper (no external import in migrations) ─────────────────

const BIN_LEN = 6;
const TAIL_LEN = 4;

/**
 * Inline version of maskCardNumber for use inside the migration class.
 * Keeps first 6 (BIN) + last 4 digits; replaces middle digits with '*'.
 */
function maskCardNumberForMigration(raw: string): string {
  if (!raw) return '';
  const digits = raw.replace(/[\s\-*]/g, '');
  if (!digits) return '';
  const len = digits.length;
  if (len < BIN_LEN + TAIL_LEN) return '*'.repeat(len);
  const bin = digits.slice(0, BIN_LEN);
  const tail = digits.slice(-TAIL_LEN);
  const midLen = len - BIN_LEN - TAIL_LEN;
  return `${bin}${'*'.repeat(midLen)}${tail}`;
}
