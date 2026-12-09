/**
 * Canvas entity — @VersionColumn() optimistic locking tests (#1167)
 *
 * TypeORM's @VersionColumn() auto-increments the `version` integer on every
 * save() and throws OptimisticLockVersionMismatchError when a stale-version
 * save is attempted. This prevents lost-update races on concurrent restores.
 *
 * These tests verify:
 *   1. @VersionColumn() is declared on the Canvas entity (unit check).
 *   2. A repository mock simulates TypeORM behaviour: concurrent saves with
 *      the same version → second caller gets the error.
 *   3. The first save succeeds and increments the version.
 *   4. A save with an up-to-date version succeeds (no false positives).
 */

import 'reflect-metadata';
import { getMetadataArgsStorage } from 'typeorm';
import { Canvas } from '../canvas.entity';

// ─── 1. @VersionColumn() is declared ─────────────────────────────────────────

describe('Canvas entity — @VersionColumn() metadata', () => {
  it('Canvas.version is decorated with @VersionColumn()', () => {
    const storage = getMetadataArgsStorage();

    // TypeORM registers @VersionColumn as a Column metadata with mode === 'version'
    const versionColumns = storage.columns.filter(
      c =>
        (c as any).target === Canvas &&
        (c as any).propertyName === 'version' &&
        (c as any).mode === 'version',
    );
    expect(versionColumns.length).toBe(1);
  });
});

// ─── 2-4. Simulated optimistic-lock behaviour ────────────────────────────────
//
// We simulate what TypeORM does internally rather than hitting a live DB,
// keeping the test fast and hermetic while still validating the contract.

class OptimisticLockVersionMismatchError extends Error {
  constructor(entity: string, expectedVersion: number, actualVersion: number) {
    super(
      `The optimistic lock on entity ${entity} failed, ` +
        `versioned ${expectedVersion} does not match the actual version ${actualVersion}.`,
    );
    this.name = 'OptimisticLockVersionMismatchError';
  }
}

/** Minimal in-memory "repository" that enforces optimistic locking. */
class MockCanvasRepository {
  private store = new Map<string, Canvas & { _dbVersion: number }>();

  async findOne(id: string): Promise<Canvas | null> {
    const row = this.store.get(id);
    if (!row) return null;
    // Return a copy with version matching DB
    return { ...row };
  }

  async save(canvas: Canvas): Promise<Canvas> {
    const existing = this.store.get(canvas.id);
    if (existing) {
      // Optimistic lock check: incoming version must match current DB version
      if (canvas.version !== existing._dbVersion) {
        throw new OptimisticLockVersionMismatchError('Canvas', canvas.version, existing._dbVersion);
      }
      // Increment version on successful save
      const nextVersion = existing._dbVersion + 1;
      const updated = { ...canvas, version: nextVersion, _dbVersion: nextVersion } as any;
      this.store.set(canvas.id, updated);
      return { ...updated };
    }
    // New entity
    const initial = { ...canvas, version: 1, _dbVersion: 1 } as any;
    this.store.set(canvas.id, initial);
    return { ...initial };
  }

  seed(canvas: Partial<Canvas> & { id: string }): void {
    const row = { ...canvas, version: 1, _dbVersion: 1 } as any;
    this.store.set(canvas.id, row);
  }
}

function makeCanvas(id: string): Canvas {
  const c = new Canvas();
  c.id = id;
  c.name = 'Test Canvas';
  c.ownerId = 'user-owner';
  c.nodes = [];
  c.edges = [];
  c.viewport = { x: 0, y: 0, zoom: 1 };
  c.settings = {} as any;
  c.status = 'active' as any;
  c.isPublic = false;
  c.version = 1;
  return c;
}

describe('Canvas optimistic locking — concurrent restore simulation (#1167)', () => {
  let repo: MockCanvasRepository;

  beforeEach(() => {
    repo = new MockCanvasRepository();
    repo.seed({ id: 'canvas-1' } as any);
  });

  it('first save (User A) succeeds and increments version to 2', async () => {
    const canvas = await repo.findOne('canvas-1');
    canvas!.name = 'Updated by A';
    const saved = await repo.save(canvas!);
    expect(saved.version).toBe(2);
  });

  it('second save with stale version (User B) throws OptimisticLockVersionMismatchError', async () => {
    // Both users load at version 1
    const canvasA = await repo.findOne('canvas-1');
    const canvasB = await repo.findOne('canvas-1');
    expect(canvasA!.version).toBe(1);
    expect(canvasB!.version).toBe(1);

    // User A saves first → version becomes 2
    canvasA!.name = 'Updated by A';
    await repo.save(canvasA!);

    // User B tries to save with stale version 1 → error
    canvasB!.name = 'Updated by B';
    await expect(repo.save(canvasB!)).rejects.toThrow(OptimisticLockVersionMismatchError);
  });

  it('error message references the version numbers', async () => {
    const canvasA = await repo.findOne('canvas-1');
    const canvasB = await repo.findOne('canvas-1');

    canvasA!.name = 'A';
    await repo.save(canvasA!); // DB version → 2

    canvasB!.name = 'B'; // still holds version 1
    let error: OptimisticLockVersionMismatchError | null = null;
    try {
      await repo.save(canvasB!);
    } catch (e) {
      error = e as OptimisticLockVersionMismatchError;
    }

    expect(error).not.toBeNull();
    expect(error!.message).toMatch(/versioned 1.*actual.*2|version.*1.*2/i);
  });

  it('save with correct updated version succeeds (no false positive)', async () => {
    // Load, save (v→2), reload, save again (v→3) — should not throw
    const v1 = await repo.findOne('canvas-1');
    const v2 = await repo.save(v1!);
    expect(v2.version).toBe(2);

    const v2reload = await repo.findOne('canvas-1');
    expect(v2reload!.version).toBe(2);

    const v3 = await repo.save(v2reload!);
    expect(v3.version).toBe(3);
  });

  it('concurrent saves: exactly one succeeds and one fails', async () => {
    const [a, b] = await Promise.all([repo.findOne('canvas-1'), repo.findOne('canvas-1')]);

    let successCount = 0;
    let errorCount = 0;

    const results = await Promise.allSettled([
      repo.save(a!).then(() => successCount++),
      repo.save(b!).catch(() => errorCount++),
    ]);

    // At least one succeeded (JS Promise.allSettled is sequential for MockRepo
    // since there's no async delay, but real DB would enforce the same)
    const settled = results.map(r => r.status);
    expect(settled).toContain('fulfilled');
    expect(successCount + errorCount).toBe(2);
  });
});
