/**
 * UndoStackScheduler — nightly DB cleanup for undo_stack_entries (#1168)
 *
 * Runs at 04:00 UTC every day to delete entries that have passed their
 * 60-day expiry date (set at insert time by UndoStackService.pushUndo).
 *
 * Pattern mirrors CanvasHistoryScheduler (#1166):
 *   - Single @Cron with 5-field expression
 *   - Log but never rethrow (cleanup failure must not crash the process)
 *   - Public compressAndClean() for admin/test invocation
 */

import { Injectable, Logger } from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import { UndoStackService } from '../../services/undo-stack.service';

@Injectable()
export class UndoStackScheduler {
  private readonly logger = new Logger(UndoStackScheduler.name);

  constructor(private readonly undoStackService: UndoStackService) {}

  /**
   * Nightly at 04:00 UTC — remove expired undo_stack_entries from DB.
   * 60-day retention matches UndoStackService.DB_EXPIRE_DAYS.
   */
  @Cron('0 4 * * *')
  async handleCleanup(): Promise<void> {
    const runId = Date.now();
    this.logger.log(`[undo-stack:${runId}] Starting nightly undo_stack_entries cleanup`);

    try {
      const deleted = await this.undoStackService.deleteExpiredEntries();
      this.logger.log(`[undo-stack:${runId}] Done — deleted=${deleted} expired undo entries`);
    } catch (error) {
      // Log but never rethrow — cleanup failure must not crash the process
      this.logger.error(
        `[undo-stack:${runId}] Cleanup failed: ${(error as Error).message}`,
        (error as Error).stack,
      );
    }
  }
}
