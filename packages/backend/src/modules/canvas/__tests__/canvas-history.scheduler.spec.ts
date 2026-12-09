/**
 * CanvasHistoryScheduler — cron trigger + behaviour tests (#1166)
 *
 * Verifies:
 *   1. @Cron('0 2 * * *') metadata is present on handleHistoryCleanup.
 *   2. handleHistoryCleanup() calls compressHistory() for each distinct canvasId.
 *   3. handleHistoryCleanup() calls cleanup_canvas_history SQL function.
 *   4. handleHistoryCleanup() calls cleanup_canvas_history_by_age SQL function.
 *   5. Per-canvas compressHistory errors are swallowed (batch continues).
 *   6. A global DataSource error is swallowed (process does not crash).
 *   7. Empty canvas_history table → no compressHistory calls, exits cleanly.
 *   8. compressAllCanvases() accumulates totals across all canvases.
 *   9. MAX_VERSIONS_PER_CANVAS / MIN_VERSIONS_TO_KEEP constants passed to SQL.
 */

import 'reflect-metadata';

const SCHEDULE_CRON_OPTIONS = 'SCHEDULE_CRON_OPTIONS';

import {
  CanvasHistoryScheduler,
  COMPRESS_MAX_AGE_MS,
  MAX_VERSIONS_PER_CANVAS,
  MIN_VERSIONS_TO_KEEP,
} from '../canvas-history.scheduler';

// ─── Mocks ────────────────────────────────────────────────────────────────────

function makeHistoryService(compressReturn: number | ((id: string) => number) = 0) {
  return {
    compressHistory: jest.fn().mockImplementation(async (id: string) => {
      return typeof compressReturn === 'function' ? compressReturn(id) : compressReturn;
    }),
  };
}

function makeDataSource(rows: { canvasId: string }[] = []) {
  const queryMock = jest.fn().mockImplementation(async (sql: string) => {
    if (sql.includes('DISTINCT')) return rows;
    if (sql.includes('cleanup_canvas_history_by_age'))
      return [{ cleanup_canvas_history_by_age: '5' }];
    if (sql.includes('cleanup_canvas_history')) return [{ cleanup_canvas_history: '3' }];
    return [];
  });
  return { query: queryMock };
}

function makeScheduler(
  historyService: ReturnType<typeof makeHistoryService>,
  dataSource: ReturnType<typeof makeDataSource>,
) {
  return new CanvasHistoryScheduler(historyService as any, dataSource as any);
}

// ─── Tests ────────────────────────────────────────────────────────────────────

describe('CanvasHistoryScheduler — #1166', () => {
  // ── 1. @Cron metadata ───────────────────────────────────────────────────────

  describe('@Cron("0 2 * * *") decorator metadata', () => {
    it('handleHistoryCleanup has @Cron schedule metadata', () => {
      const metadata = Reflect.getMetadata(
        SCHEDULE_CRON_OPTIONS,
        CanvasHistoryScheduler.prototype.handleHistoryCleanup,
      );
      expect(metadata).toBeDefined();
    });

    it('cron expression is "0 2 * * *" (nightly 02:00)', () => {
      const metadata = Reflect.getMetadata(
        SCHEDULE_CRON_OPTIONS,
        CanvasHistoryScheduler.prototype.handleHistoryCleanup,
      );
      // @nestjs/schedule stores the expression in the metadata object
      const cronExpr = typeof metadata === 'string' ? metadata : metadata?.cronTime;
      expect(cronExpr).toBe('0 2 * * *');
    });
  });

  // ── 2. compressHistory called per canvas ───────────────────────────────────

  describe('compressHistory delegation', () => {
    it('calls compressHistory for each distinct canvasId', async () => {
      const rows = [{ canvasId: 'c1' }, { canvasId: 'c2' }, { canvasId: 'c3' }];
      const hs = makeHistoryService(4);
      const ds = makeDataSource(rows);
      const scheduler = makeScheduler(hs, ds);

      await scheduler.handleHistoryCleanup();

      expect(hs.compressHistory).toHaveBeenCalledTimes(3);
      expect(hs.compressHistory).toHaveBeenCalledWith('c1', COMPRESS_MAX_AGE_MS);
      expect(hs.compressHistory).toHaveBeenCalledWith('c2', COMPRESS_MAX_AGE_MS);
      expect(hs.compressHistory).toHaveBeenCalledWith('c3', COMPRESS_MAX_AGE_MS);
    });

    it('passes COMPRESS_MAX_AGE_MS = 30 days to compressHistory', () => {
      expect(COMPRESS_MAX_AGE_MS).toBe(30 * 24 * 60 * 60 * 1000);
    });

    it('does NOT call compressHistory when canvas_history is empty', async () => {
      const hs = makeHistoryService();
      const ds = makeDataSource([]);
      const scheduler = makeScheduler(hs, ds);

      await scheduler.handleHistoryCleanup();

      expect(hs.compressHistory).not.toHaveBeenCalled();
    });
  });

  // ── 3. SQL cleanup_canvas_history called ──────────────────────────────────

  describe('SQL cleanup_canvas_history', () => {
    it('calls cleanup_canvas_history SQL function', async () => {
      const ds = makeDataSource([{ canvasId: 'c1' }]);
      const scheduler = makeScheduler(makeHistoryService(), ds);

      await scheduler.handleHistoryCleanup();

      const calls: string[] = (ds.query as jest.Mock).mock.calls.map(c => c[0] as string);
      expect(calls.some(s => s.includes('cleanup_canvas_history('))).toBe(true);
    });

    it('passes MAX_VERSIONS_PER_CANVAS to cleanup_canvas_history', async () => {
      const ds = makeDataSource([{ canvasId: 'c1' }]);
      const scheduler = makeScheduler(makeHistoryService(), ds);

      await scheduler.handleHistoryCleanup();

      const capCall = (ds.query as jest.Mock).mock.calls.find(
        c =>
          (c[0] as string).includes('cleanup_canvas_history(') &&
          !(c[0] as string).includes('by_age'),
      );
      expect(capCall).toBeDefined();
      expect(capCall[1]).toEqual([MAX_VERSIONS_PER_CANVAS]);
    });

    it('MAX_VERSIONS_PER_CANVAS constant is 100', () => {
      expect(MAX_VERSIONS_PER_CANVAS).toBe(100);
    });
  });

  // ── 4. SQL cleanup_canvas_history_by_age called ───────────────────────────

  describe('SQL cleanup_canvas_history_by_age', () => {
    it('calls cleanup_canvas_history_by_age SQL function', async () => {
      const ds = makeDataSource([{ canvasId: 'c1' }]);
      const scheduler = makeScheduler(makeHistoryService(), ds);

      await scheduler.handleHistoryCleanup();

      const calls: string[] = (ds.query as jest.Mock).mock.calls.map(c => c[0] as string);
      expect(calls.some(s => s.includes('cleanup_canvas_history_by_age'))).toBe(true);
    });

    it('passes 30-day interval and MIN_VERSIONS_TO_KEEP', async () => {
      const ds = makeDataSource([{ canvasId: 'c1' }]);
      const scheduler = makeScheduler(makeHistoryService(), ds);

      await scheduler.handleHistoryCleanup();

      const ageCall = (ds.query as jest.Mock).mock.calls.find(c =>
        (c[0] as string).includes('cleanup_canvas_history_by_age'),
      );
      expect(ageCall).toBeDefined();
      expect(ageCall[1]).toEqual(['30 days', MIN_VERSIONS_TO_KEEP]);
    });

    it('MIN_VERSIONS_TO_KEEP constant is 10', () => {
      expect(MIN_VERSIONS_TO_KEEP).toBe(10);
    });
  });

  // ── 5. Per-canvas compressHistory errors are swallowed ────────────────────

  describe('error resilience — per-canvas failure', () => {
    it('continues processing other canvases when one compressHistory throws', async () => {
      const rows = [{ canvasId: 'ok1' }, { canvasId: 'bad' }, { canvasId: 'ok2' }];
      const hs = makeHistoryService();
      (hs.compressHistory as jest.Mock).mockImplementation(async (id: string) => {
        if (id === 'bad') throw new Error('DB error');
        return 2;
      });
      const ds = makeDataSource(rows);
      const scheduler = makeScheduler(hs, ds);

      // Must not throw
      await expect(scheduler.handleHistoryCleanup()).resolves.not.toThrow();

      // All 3 canvases were attempted
      expect(hs.compressHistory).toHaveBeenCalledTimes(3);
    });

    it('returns total compressed count excluding failed canvases', async () => {
      const rows = [{ canvasId: 'a' }, { canvasId: 'b' }];
      const hs = makeHistoryService();
      (hs.compressHistory as jest.Mock).mockImplementation(async (id: string) => {
        if (id === 'a') return 5;
        throw new Error('timeout');
      });
      const ds = makeDataSource(rows);
      const scheduler = makeScheduler(hs, ds);

      const total = await scheduler.compressAllCanvases();
      expect(total).toBe(5); // 'b' threw, only 'a' counted
    });
  });

  // ── 6. Global DataSource error is swallowed ───────────────────────────────

  describe('error resilience — global failure', () => {
    it('does NOT throw when DataSource.query rejects', async () => {
      const hs = makeHistoryService();
      const ds = { query: jest.fn().mockRejectedValue(new Error('connection lost')) };
      const scheduler = makeScheduler(hs, ds as any);

      await expect(scheduler.handleHistoryCleanup()).resolves.not.toThrow();
    });
  });

  // ── 7. Empty table → zero calls ───────────────────────────────────────────

  describe('empty canvas_history table', () => {
    it('compressAllCanvases returns 0 when table is empty', async () => {
      const ds = makeDataSource([]);
      const hs = makeHistoryService();
      const scheduler = makeScheduler(hs, ds);

      const total = await scheduler.compressAllCanvases();
      expect(total).toBe(0);
    });
  });

  // ── 8. compressAllCanvases accumulates totals ─────────────────────────────

  describe('compressAllCanvases total accumulation', () => {
    it('sums compressed count from all canvases', async () => {
      const rows = [{ canvasId: 'x' }, { canvasId: 'y' }, { canvasId: 'z' }];
      const hs = makeHistoryService(id => ({ x: 3, y: 7, z: 0 })[id] ?? 0);
      const ds = makeDataSource(rows);
      const scheduler = makeScheduler(hs, ds);

      const total = await scheduler.compressAllCanvases();
      expect(total).toBe(10); // 3+7+0
    });
  });
});
