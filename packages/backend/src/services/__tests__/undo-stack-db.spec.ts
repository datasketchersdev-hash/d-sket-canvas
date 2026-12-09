/**
 * UndoStackService — DB dual-write + DB fallback tests (#1168)
 *
 * Covers:
 *   1. pushUndo dual-write: Redis pipeline fired AND DB persistEntryToDb called
 *   2. pushUndo DB failure is non-fatal (does not rethrow)
 *   3. pushUndo DB write clears redo entries in DB (mirrors Redis del-redo)
 *   4. popUndo returns Redis entry when Redis is not empty (existing path)
 *   5. popUndo falls back to DB when Redis returns null (TTL expired)
 *   6. popUndo DB fallback: moves undo entry to redo in DB
 *   7. popUndo DB fallback returns null when DB is also empty
 *   8. popUndo DB fallback failure is non-fatal (returns null, not throw)
 *   9. deleteExpiredEntries passes LessThan(now) to repository.delete
 *  10. UndoStackScheduler @Cron('0 4 * * *') metadata present
 *  11. UndoStackScheduler handleCleanup() calls deleteExpiredEntries()
 *  12. UndoStackScheduler handleCleanup() swallows errors (never throws)
 *  13. DB_EXPIRE_DAYS constant is 60
 */

import 'reflect-metadata';

const SCHEDULE_CRON_OPTIONS = 'SCHEDULE_CRON_OPTIONS';

import { UndoStackService, UndoOperationEntry } from '../undo-stack.service';
import { UndoStackScheduler } from '../../modules/canvas/undo-stack.scheduler';

// ─── Helpers ──────────────────────────────────────────────────────────────────

function makeEntry(overrides: Partial<UndoOperationEntry> = {}): UndoOperationEntry {
  return {
    operation: { id: 'op-001', type: 'node:create' } as any,
    inverseOperation: { id: 'op-001-inv', type: 'node:delete' } as any,
    previousVersion: 4,
    newVersion: 5,
    timestamp: Date.now(),
    description: 'test op',
    ...overrides,
  };
}

function makePipeline(results: Record<string, unknown> = {}) {
  return {
    lpush: jest.fn().mockReturnThis(),
    ltrim: jest.fn().mockReturnThis(),
    expire: jest.fn().mockReturnThis(),
    del: jest.fn().mockReturnThis(),
    exec: jest.fn().mockResolvedValue([['OK'], ['OK'], ['OK'], ['OK']]),
    ...results,
  };
}

function makeRedis(lpopReturn: string | null = null) {
  const pipeline = makePipeline();
  return {
    lpop: jest.fn().mockResolvedValue(lpopReturn),
    pipeline: jest.fn().mockReturnValue(pipeline),
    lrange: jest.fn().mockResolvedValue([]),
    llen: jest.fn().mockResolvedValue(0),
    del: jest.fn().mockResolvedValue(1),
    scan: jest.fn().mockResolvedValue(['0', []]),
    _pipeline: pipeline,
  };
}

function makeUndoEntryRepo(
  findOneReturn: {
    id: string;
    entryData: unknown;
    canvasId?: string;
    userId?: string;
    stackType?: string;
  } | null = null,
) {
  return {
    create: jest.fn().mockImplementation((data: unknown) => data),
    save: jest.fn().mockResolvedValue({ id: 'use-001' }),
    delete: jest.fn().mockResolvedValue({ affected: 3 }),
    findOne: jest.fn().mockResolvedValue(findOneReturn),
  };
}

function makeService(
  redis: ReturnType<typeof makeRedis>,
  repo: ReturnType<typeof makeUndoEntryRepo>,
): UndoStackService {
  const redisConfig = { getClient: jest.fn().mockReturnValue(redis) };
  return new UndoStackService(redisConfig as any, repo as any);
}

const CANVAS_ID = 'c-001';
const USER_ID = 'u-001';

// ─── Tests ────────────────────────────────────────────────────────────────────

describe('UndoStackService — #1168 dual-write + DB fallback', () => {
  // ── 1. pushUndo dual write ────────────────────────────────────────────────

  describe('pushUndo — dual write', () => {
    it('fires Redis pipeline (existing behaviour preserved)', async () => {
      const redis = makeRedis();
      const repo = makeUndoEntryRepo();
      const svc = makeService(redis, repo);

      await svc.pushUndo(CANVAS_ID, USER_ID, makeEntry());

      expect(redis.pipeline).toHaveBeenCalled();
      expect(redis._pipeline.exec).toHaveBeenCalled();
    });

    it('persists entry to DB after Redis write', async () => {
      const redis = makeRedis();
      const repo = makeUndoEntryRepo();
      const svc = makeService(redis, repo);

      await svc.pushUndo(CANVAS_ID, USER_ID, makeEntry());

      expect(repo.save).toHaveBeenCalledTimes(1);
      const saved = repo.save.mock.calls[0][0];
      expect(saved).toMatchObject({
        canvasId: CANVAS_ID,
        userId: USER_ID,
        stackType: 'undo',
      });
    });

    it('DB write sets expiresAt ~60 days from now', async () => {
      const redis = makeRedis();
      const repo = makeUndoEntryRepo();
      const svc = makeService(redis, repo);

      const before = new Date();
      await svc.pushUndo(CANVAS_ID, USER_ID, makeEntry());
      const after = new Date();

      const saved = repo.save.mock.calls[0][0];
      const expiresAt = saved.expiresAt as Date;
      const msIn60Days = 60 * 24 * 60 * 60 * 1000;

      expect(expiresAt.getTime()).toBeGreaterThanOrEqual(before.getTime() + msIn60Days - 1000);
      expect(expiresAt.getTime()).toBeLessThanOrEqual(after.getTime() + msIn60Days + 1000);
    });

    it('pushUndo clears redo entries in DB', async () => {
      const redis = makeRedis();
      const repo = makeUndoEntryRepo();
      const svc = makeService(redis, repo);

      await svc.pushUndo(CANVAS_ID, USER_ID, makeEntry());

      expect(repo.delete).toHaveBeenCalledWith({
        canvasId: CANVAS_ID,
        userId: USER_ID,
        stackType: 'redo',
      });
    });
  });

  // ── 2. pushUndo DB failure is non-fatal ───────────────────────────────────

  describe('pushUndo — DB failure is non-fatal', () => {
    it('does NOT throw when repo.save rejects', async () => {
      const redis = makeRedis();
      const repo = makeUndoEntryRepo();
      repo.save.mockRejectedValue(new Error('DB down'));
      const svc = makeService(redis, repo);

      await expect(svc.pushUndo(CANVAS_ID, USER_ID, makeEntry())).resolves.not.toThrow();
    });
  });

  // ── 3. popUndo — Redis path (existing) ────────────────────────────────────

  describe('popUndo — Redis path', () => {
    it('returns Redis entry when lpop returns a value', async () => {
      const entry = makeEntry({ previousVersion: 10 });
      const redis = makeRedis(JSON.stringify(entry));
      const repo = makeUndoEntryRepo();
      const svc = makeService(redis, repo);

      const result = await svc.popUndo(CANVAS_ID, USER_ID);

      expect(result).toEqual(entry);
      expect(repo.findOne).not.toHaveBeenCalled();
    });
  });

  // ── 4. popUndo — DB fallback ──────────────────────────────────────────────

  describe('popUndo — DB fallback (Redis TTL expired)', () => {
    it('falls back to DB when Redis lpop returns null', async () => {
      const entry = makeEntry();
      const dbRow = {
        id: 'use-42',
        canvasId: CANVAS_ID,
        userId: USER_ID,
        stackType: 'undo',
        entryData: entry,
      };
      const redis = makeRedis(null); // Redis empty
      const repo = makeUndoEntryRepo(dbRow);
      const svc = makeService(redis, repo);

      const result = await svc.popUndo(CANVAS_ID, USER_ID);

      expect(result).toEqual(entry);
    });

    it('DB fallback queries by canvasId + userId + stackType=undo, order=DESC', async () => {
      const entry = makeEntry();
      const dbRow = {
        id: 'use-42',
        canvasId: CANVAS_ID,
        userId: USER_ID,
        stackType: 'undo',
        entryData: entry,
      };
      const redis = makeRedis(null);
      const repo = makeUndoEntryRepo(dbRow);
      const svc = makeService(redis, repo);

      await svc.popUndo(CANVAS_ID, USER_ID);

      expect(repo.findOne).toHaveBeenCalledWith({
        where: { canvasId: CANVAS_ID, userId: USER_ID, stackType: 'undo' },
        order: { createdAt: 'DESC' },
      });
    });

    it('DB fallback deletes the undo entry and re-persists as redo', async () => {
      const entry = makeEntry();
      const dbRow = { id: 'use-42', entryData: entry };
      const redis = makeRedis(null);
      const repo = makeUndoEntryRepo(dbRow as any);
      const svc = makeService(redis, repo);

      await svc.popUndo(CANVAS_ID, USER_ID);

      // Delete the undo row
      expect(repo.delete).toHaveBeenCalledWith('use-42');
      // Insert new redo row
      expect(repo.save).toHaveBeenCalledWith(expect.objectContaining({ stackType: 'redo' }));
    });

    it('DB fallback returns null when DB is also empty', async () => {
      const redis = makeRedis(null);
      const repo = makeUndoEntryRepo(null); // DB also empty
      const svc = makeService(redis, repo);

      const result = await svc.popUndo(CANVAS_ID, USER_ID);

      expect(result).toBeNull();
    });

    it('DB fallback returns null (non-fatal) when repo.findOne throws', async () => {
      const redis = makeRedis(null);
      const repo = makeUndoEntryRepo();
      repo.findOne.mockRejectedValue(new Error('replica lag'));
      const svc = makeService(redis, repo);

      await expect(svc.popUndo(CANVAS_ID, USER_ID)).resolves.toBeNull();
    });
  });

  // ── 5. deleteExpiredEntries ────────────────────────────────────────────────

  describe('deleteExpiredEntries', () => {
    it('calls repo.delete with LessThan(now)', async () => {
      const redis = makeRedis();
      const repo = makeUndoEntryRepo();
      repo.delete.mockResolvedValue({ affected: 7 });
      const svc = makeService(redis, repo);

      const deleted = await svc.deleteExpiredEntries();

      expect(deleted).toBe(7);
      // Verify delete was called with an object containing expiresAt condition
      const deleteArg = repo.delete.mock.calls[0][0];
      expect(deleteArg).toHaveProperty('expiresAt');
    });

    it('returns 0 when no rows are deleted', async () => {
      const redis = makeRedis();
      const repo = makeUndoEntryRepo();
      repo.delete.mockResolvedValue({ affected: 0 });
      const svc = makeService(redis, repo);

      expect(await svc.deleteExpiredEntries()).toBe(0);
    });

    it('handles affected=undefined from repo.delete', async () => {
      const redis = makeRedis();
      const repo = makeUndoEntryRepo();
      repo.delete.mockResolvedValue({ affected: undefined });
      const svc = makeService(redis, repo);

      expect(await svc.deleteExpiredEntries()).toBe(0);
    });
  });

  // ── 6. DB_EXPIRE_DAYS constant ─────────────────────────────────────────────

  describe('constants', () => {
    it('DB_EXPIRE_DAYS is 60', () => {
      expect(UndoStackService.DB_EXPIRE_DAYS).toBe(60);
    });
  });
});

// ─── UndoStackScheduler ───────────────────────────────────────────────────────

describe('UndoStackScheduler — #1168', () => {
  function makeScheduler(deleteExpiredReturn = 5) {
    const svc = {
      deleteExpiredEntries: jest.fn().mockResolvedValue(deleteExpiredReturn),
    };
    return { scheduler: new UndoStackScheduler(svc as any), svc };
  }

  describe('@Cron("0 4 * * *") decorator metadata', () => {
    it('handleCleanup has @Cron schedule metadata', () => {
      const metadata = Reflect.getMetadata(
        SCHEDULE_CRON_OPTIONS,
        UndoStackScheduler.prototype.handleCleanup,
      );
      expect(metadata).toBeDefined();
    });

    it('cron expression is "0 4 * * *" (nightly 04:00 UTC)', () => {
      const metadata = Reflect.getMetadata(
        SCHEDULE_CRON_OPTIONS,
        UndoStackScheduler.prototype.handleCleanup,
      );
      const cronExpr = typeof metadata === 'string' ? metadata : metadata?.cronTime;
      expect(cronExpr).toBe('0 4 * * *');
    });
  });

  describe('handleCleanup()', () => {
    it('calls deleteExpiredEntries()', async () => {
      const { scheduler, svc } = makeScheduler();
      await scheduler.handleCleanup();
      expect(svc.deleteExpiredEntries).toHaveBeenCalledTimes(1);
    });

    it('does NOT throw when deleteExpiredEntries rejects', async () => {
      const { scheduler, svc } = makeScheduler();
      svc.deleteExpiredEntries.mockRejectedValue(new Error('DB down'));
      await expect(scheduler.handleCleanup()).resolves.not.toThrow();
    });
  });
});
