/**
 * Canvas History Cleanup Scheduler (#1166)
 *
 * Runs nightly at 02:00 UTC to keep canvas_history table size bounded:
 *
 *   Step 1 — compressHistory (TypeORM): per-canvas, removes intermediate
 *     history rows older than 30 days, keeping every-10th-version snapshots
 *     and RESTORE entries.
 *
 *   Step 2 — cleanup_canvas_history (SQL function): globally enforces a hard
 *     cap of 100 versions per canvas, removing oldest excess rows.
 *
 *   Step 3 — cleanup_canvas_history_by_age (SQL function): removes rows older
 *     than 30 days while guaranteeing at least 10 versions per canvas survive.
 *
 * All three steps are additive: Step 1 is TypeORM-aware, Steps 2-3 are bulk
 * SQL and serve as safety nets for edge cases (e.g., extremely active canvases
 * that bypass Step 1's per-row logic).
 */

import { Injectable, Logger } from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import { HistoryService } from './history.service';

/** 30 days in milliseconds — passed to compressHistory */
export const COMPRESS_MAX_AGE_MS = 30 * 24 * 60 * 60 * 1000;

/** Hard cap: keep at most this many versions per canvas via SQL function */
export const MAX_VERSIONS_PER_CANVAS = 100;

/** Minimum versions that must always survive the age-based cleanup */
export const MIN_VERSIONS_TO_KEEP = 10;

@Injectable()
export class CanvasHistoryScheduler {
  private readonly logger = new Logger(CanvasHistoryScheduler.name);

  constructor(
    private readonly historyService: HistoryService,
    @InjectDataSource()
    private readonly dataSource: DataSource,
  ) {}

  /**
   * Nightly at 02:00 UTC — compress and purge stale canvas history.
   *
   * #1166: Cron expression '0 2 * * *' = "at 02:00 every day".
   * NestJS @nestjs/schedule maps this to node-cron which uses 5-field syntax.
   */
  @Cron('0 2 * * *')
  async handleHistoryCleanup(): Promise<void> {
    const runId = Date.now();
    this.logger.log(`[history-cleanup:${runId}] Starting nightly history cleanup`);

    try {
      // ── Step 1: TypeORM per-canvas compressHistory ─────────────────────────
      const totalCompressed = await this.compressAllCanvases(runId);

      // ── Step 2: SQL cleanup_canvas_history (cap at MAX_VERSIONS_PER_CANVAS) ─
      const [sqlCapResult] = await this.dataSource.query<[{ cleanup_canvas_history: string }]>(
        `SELECT cleanup_canvas_history($1)`,
        [MAX_VERSIONS_PER_CANVAS],
      );
      const sqlCapDeleted = parseInt(sqlCapResult?.cleanup_canvas_history ?? '0', 10);

      // ── Step 3: SQL cleanup_canvas_history_by_age (30-day age purge) ────────
      const [sqlAgeResult] = await this.dataSource.query<
        [{ cleanup_canvas_history_by_age: string }]
      >(`SELECT cleanup_canvas_history_by_age($1::INTERVAL, $2)`, [
        '30 days',
        MIN_VERSIONS_TO_KEEP,
      ]);
      const sqlAgeDeleted = parseInt(sqlAgeResult?.cleanup_canvas_history_by_age ?? '0', 10);

      this.logger.log(
        `[history-cleanup:${runId}] Done — ` +
          `compressed=${totalCompressed} rows, ` +
          `sql-cap-deleted=${sqlCapDeleted}, ` +
          `sql-age-deleted=${sqlAgeDeleted}`,
      );
    } catch (error) {
      // Log but do not rethrow — a cleanup failure must not crash the process
      this.logger.error(
        `[history-cleanup:${runId}] Cleanup failed: ${(error as Error).message}`,
        (error as Error).stack,
      );
    }
  }

  /**
   * Fetch all active canvas IDs and compress each one's history.
   * Returns the total number of rows removed across all canvases.
   *
   * Exposed as a public method so it can be called from tests or admin endpoints.
   */
  async compressAllCanvases(runId?: number): Promise<number> {
    // Fetch distinct canvas IDs that have history entries (avoids full canvas table scan)
    const rows = await this.dataSource.query<{ canvasId: string }[]>(
      `SELECT DISTINCT "canvasId" FROM canvas_history`,
    );

    if (rows.length === 0) {
      this.logger.debug(`[history-cleanup:${runId ?? '-'}] No canvas history rows found`);
      return 0;
    }

    this.logger.log(
      `[history-cleanup:${runId ?? '-'}] Compressing history for ${rows.length} canvases`,
    );

    let totalCompressed = 0;

    for (const { canvasId } of rows) {
      try {
        const compressed = await this.historyService.compressHistory(canvasId, COMPRESS_MAX_AGE_MS);
        totalCompressed += compressed;
      } catch (err) {
        // Per-canvas errors are logged but do not abort the batch
        this.logger.warn(
          `[history-cleanup:${runId ?? '-'}] compressHistory failed for canvas ${canvasId}: ${(err as Error).message}`,
        );
      }
    }

    return totalCompressed;
  }
}
