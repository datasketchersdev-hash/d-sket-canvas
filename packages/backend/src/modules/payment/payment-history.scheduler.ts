/**
 * PaymentHistoryScheduler — nightly history cleanup (#1150)
 *
 * Runs at 03:00 UTC every day to keep metadata.history[] bounded while
 * preserving every entry forever in payment_history_archive (compliance).
 *
 * Three-step cleanup (mirrors canvas-history.scheduler.ts from #1166):
 *
 *   Step 1 — compress_payment_history SQL function:
 *     • Moves entries older than ARCHIVE_AGE_INTERVAL (default 90 days) to archive
 *     • Moves entries beyond HISTORY_CAP_PER_PAYMENT (default 50) to archive
 *
 * All archived rows are NEVER deleted — regulatory requirement.
 * Set PAYMENT_HISTORY_ROUND_ROBIN_THRESHOLD=100 to disable Step 1 in tests.
 */

import { Injectable, Logger } from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';

/** Max history entries kept in metadata.history[] per payment */
export const HISTORY_CAP_PER_PAYMENT = 50;

/** Entries older than this are moved to archive */
export const ARCHIVE_AGE_INTERVAL = '90 days';

@Injectable()
export class PaymentHistoryScheduler {
  private readonly logger = new Logger(PaymentHistoryScheduler.name);

  constructor(
    @InjectDataSource()
    private readonly dataSource: DataSource,
  ) {}

  /**
   * Nightly at 03:00 UTC — compress and archive stale payment history.
   *
   * #1150: Cron expression '0 3 * * *' = "at 03:00 every day".
   * Uses the same @Cron NestJS pattern as CanvasHistoryScheduler (#1166).
   */
  @Cron('0 3 * * *')
  async handleHistoryCleanup(): Promise<void> {
    const runId = Date.now();
    this.logger.log(`[payment-history:${runId}] Starting nightly payment history cleanup`);

    try {
      const archived = await this.compressAndArchive(runId);

      this.logger.log(
        `[payment-history:${runId}] Done — archived=${archived} rows moved to payment_history_archive`,
      );
    } catch (error) {
      // Log but never rethrow — cleanup failure must not crash the process
      this.logger.error(
        `[payment-history:${runId}] Cleanup failed: ${(error as Error).message}`,
        (error as Error).stack,
      );
    }
  }

  /**
   * Run compress_payment_history SQL function.
   * Returns the number of history entries moved to the archive.
   *
   * Public so it can be invoked from admin endpoints or tests.
   */
  async compressAndArchive(runId?: number): Promise<number> {
    const label = `[payment-history:${runId ?? '-'}]`;

    // Count payments with history before compression
    const [countRow] = await this.dataSource.query<[{ cnt: string }]>(`
      SELECT COUNT(*)::text AS cnt
      FROM   payments
      WHERE  metadata->'history' IS NOT NULL
        AND  jsonb_array_length(metadata->'history') > 0
    `);
    const paymentsWithHistory = parseInt(countRow?.cnt ?? '0', 10);

    if (paymentsWithHistory === 0) {
      this.logger.debug(`${label} No payments with history — skipping`);
      return 0;
    }

    this.logger.log(`${label} Compressing history for ${paymentsWithHistory} payments`);

    const [result] = await this.dataSource.query<[{ compress_payment_history: string }]>(
      `SELECT compress_payment_history($1::INT, $2::INTERVAL)`,
      [HISTORY_CAP_PER_PAYMENT, ARCHIVE_AGE_INTERVAL],
    );
    const archived = parseInt(result?.compress_payment_history ?? '0', 10);

    this.logger.log(`${label} ${archived} history entries archived`);
    return archived;
  }
}
