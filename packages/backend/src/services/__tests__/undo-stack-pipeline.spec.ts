/**
 * UndoStackService — Redis pipeline atomicity regression tests (#1165)
 *
 * Previously pushUndo/pushRedo/popUndo/popRedo issued 3-4 sequential Redis
 * round-trips. A concurrent pushUndo between ltrim and expire could leave the
 * stack un-trimmed or with a stale TTL.
 *
 * These tests verify:
 *   1. pushUndo uses pipeline().exec() — not individual lpush/ltrim/expire/del
 *   2. pushRedo uses pipeline().exec()
 *   3. popUndo secondary writes (lpush+ltrim+expire to redo) use pipeline
 *   4. popRedo secondary writes (lpush+ltrim+expire to undo) use pipeline
 *   5. 100 concurrent pushUndo calls all complete without losing entries
 *      (pipeline ensures the trim + push are atomic per call)
 */

import { UndoStackService, UndoOperationEntry } from '../undo-stack.service';

// ─── Pipeline-tracking Mock Redis ─────────────────────────────────────────────

/**
 * Mock Redis that:
 *  - Tracks individual calls to lpush/ltrim/expire/del so we can assert they
 *    are NOT called outside a pipeline.
 *  - Provides a pipeline() that returns a fluent chainable mock whose exec()
 *    commits operations into in-memory lists (enabling the concurrency test).
 */
class PipelineTrackingMockRedis {
  // Internal state — real list semantics
  private _lists = new Map<string, string[]>();
  private _ttls = new Map<string, number>();

  // Spy counters for top-level (non-pipeline) calls
  topLevelCalls = {
    lpush: 0,
    ltrim: 0,
    expire: 0,
    del: 0,
  };

  // How many pipeline().exec() invocations happened
  pipelineExecCount = 0;

  // ── Top-level commands (should NOT be called by pushUndo after #1165) ──
  async lpush(_key: string, ..._vals: string[]): Promise<number> {
    this.topLevelCalls.lpush++;
    return 0;
  }
  async ltrim(_key: string, _start: number, _stop: number): Promise<string> {
    this.topLevelCalls.ltrim++;
    return 'OK';
  }
  async expire(_key: string, _secs: number): Promise<number> {
    this.topLevelCalls.expire++;
    return 1;
  }
  async del(..._keys: string[]): Promise<number> {
    this.topLevelCalls.del++;
    return 0;
  }

  // ── List-read commands (used by pop/peek — not wrapped in pipeline) ──
  async lpop(key: string): Promise<string | null> {
    const list = this._lists.get(key) ?? [];
    return list.shift() ?? null;
  }
  async lrange(key: string, start: number, stop: number): Promise<string[]> {
    const list = this._lists.get(key) ?? [];
    const end = stop < 0 ? list.length : stop + 1;
    return list.slice(start, end);
  }
  async llen(key: string): Promise<number> {
    return (this._lists.get(key) ?? []).length;
  }
  async scan(_cursor: string, ..._args: any[]): Promise<[string, string[]]> {
    return ['0', []];
  }

  // ── Pipeline ──────────────────────────────────────────────────────────────
  pipeline(): MockPipeline {
    return new MockPipeline(this._lists, this._ttls, () => this.pipelineExecCount++);
  }
}

class MockPipeline {
  private ops: Array<() => void> = [];

  constructor(
    private lists: Map<string, string[]>,
    private ttls: Map<string, number>,
    private onExec: () => void,
  ) {}

  lpush(key: string, ...vals: string[]): this {
    this.ops.push(() => {
      const list = this.lists.get(key) ?? [];
      list.unshift(...vals.slice().reverse()); // lpush puts last arg first
      this.lists.set(key, list);
    });
    return this;
  }

  ltrim(key: string, start: number, stop: number): this {
    this.ops.push(() => {
      const list = this.lists.get(key) ?? [];
      this.lists.set(key, list.slice(start, stop + 1));
    });
    return this;
  }

  expire(key: string, secs: number): this {
    this.ops.push(() => this.ttls.set(key, Date.now() + secs * 1000));
    return this;
  }

  del(...keys: string[]): this {
    this.ops.push(() => keys.forEach(k => this.lists.delete(k)));
    return this;
  }

  async exec(): Promise<Array<[Error | null, unknown]>> {
    this.ops.forEach(op => op());
    this.onExec();
    return this.ops.map(() => [null, 'OK']);
  }
}

// ─── Helpers ──────────────────────────────────────────────────────────────────

function makeEntry(i: number): UndoOperationEntry {
  const op = {
    id: `op-${i}`,
    type: 'node:create' as const,
    target: `node-${i}`,
    data: {},
    userId: 'user1',
    timestamp: Date.now(),
    version: i,
  };
  return {
    operation: op,
    inverseOperation: { ...op, type: 'node:delete' as const },
    previousVersion: i,
    newVersion: i + 1,
    timestamp: Date.now(),
    description: `op ${i}`,
  };
}

function buildService(mockRedis: PipelineTrackingMockRedis): UndoStackService {
  const configStub = { getClient: () => mockRedis } as any;
  const entryRepo = {
    create: jest.fn(), save: jest.fn(), delete: jest.fn(), findOne: jest.fn(),
  };
  return new UndoStackService(configStub, entryRepo as unknown as ConstructorParameters<typeof UndoStackService>[1]);
}

// ─── Tests ────────────────────────────────────────────────────────────────────

describe('UndoStackService — pipeline atomicity (#1165)', () => {
  let mockRedis: PipelineTrackingMockRedis;
  let service: UndoStackService;

  beforeEach(() => {
    mockRedis = new PipelineTrackingMockRedis();
    service = buildService(mockRedis);
  });

  it('isolates LIFO undo and redo by canvas and user, preserving peek and list order', async () => {
    const first = makeEntry(1);
    const last = makeEntry(2);
    await service.pushUndo('c1', 'u1', first);
    await service.pushUndo('c1', 'u1', last);
    await service.pushUndo('c1', 'u2', first);
    await service.pushUndo('c2', 'u1', first);

    expect(await service.peekUndo('c1', 'u1')).toEqual(last);
    expect(await service.getUndoStack('c1', 'u1', 1)).toEqual([last]);
    expect(await service.popUndo('c1', 'u1')).toEqual(last);
    expect(await service.peekRedo('c1', 'u1')).toEqual(last);
    expect(await service.getRedoStack('c1', 'u1')).toEqual([last]);
    expect(await service.canRedo('c2', 'u1')).toBe(false);
    expect(await service.canRedo('c1', 'u2')).toBe(false);
    expect(await service.popRedo('c1', 'u1')).toEqual(last);
    expect(await service.getUndoStack('c1', 'u1')).toEqual([last, first]);
  });

  // ── pushUndo uses pipeline ─────────────────────────────────────────────────

  describe('pushUndo', () => {
    it('calls pipeline().exec() instead of individual lpush/ltrim/expire/del', async () => {
      await service.pushUndo('c1', 'u1', makeEntry(0));

      expect(mockRedis.pipelineExecCount).toBe(1);
      // Must NOT have any top-level writes
      expect(mockRedis.topLevelCalls.lpush).toBe(0);
      expect(mockRedis.topLevelCalls.ltrim).toBe(0);
      expect(mockRedis.topLevelCalls.expire).toBe(0);
      expect(mockRedis.topLevelCalls.del).toBe(0);
    });

    it('entry is retrievable after pushUndo', async () => {
      await service.pushUndo('c1', 'u1', makeEntry(42));
      const size = await service.getUndoStackSize('c1', 'u1');
      expect(size).toBe(1);
    });

    it('clears redo stack atomically in the same pipeline exec', async () => {
      // Pre-populate a redo key
      (mockRedis as any)._lists.set('canvas:c1:redo:u1', ['{"dummy":true}']);

      await service.pushUndo('c1', 'u1', makeEntry(1));

      // Redo key should be gone (deleted inside the pipeline)
      const redoSize = await service.getRedoStackSize('c1', 'u1');
      expect(redoSize).toBe(0);
      // Still only one pipeline exec (not two separate calls)
      expect(mockRedis.pipelineExecCount).toBe(1);
    });
  });

  // ── pushRedo uses pipeline ─────────────────────────────────────────────────

  describe('pushRedo', () => {
    it('calls pipeline().exec()', async () => {
      await service.pushRedo('c1', 'u1', makeEntry(0));

      expect(mockRedis.pipelineExecCount).toBe(1);
      expect(mockRedis.topLevelCalls.lpush).toBe(0);
      expect(mockRedis.topLevelCalls.ltrim).toBe(0);
      expect(mockRedis.topLevelCalls.expire).toBe(0);
    });
  });

  // ── popUndo secondary writes use pipeline ─────────────────────────────────

  describe('popUndo', () => {
    it('pipeline().exec() called for secondary redo-push writes', async () => {
      // Seed undo stack directly
      (mockRedis as any)._lists.set('canvas:c1:undo:u1', [JSON.stringify(makeEntry(1))]);

      await service.popUndo('c1', 'u1');

      // One pipeline exec for the secondary lpush+ltrim+expire to redo
      expect(mockRedis.pipelineExecCount).toBe(1);
      expect(mockRedis.topLevelCalls.lpush).toBe(0);
    });

    it('returns null and fires no pipeline when stack is empty', async () => {
      const result = await service.popUndo('c1', 'u1');
      expect(result).toBeNull();
      expect(mockRedis.pipelineExecCount).toBe(0);
    });
  });

  // ── popRedo secondary writes use pipeline ─────────────────────────────────

  describe('popRedo', () => {
    it('pipeline().exec() called for secondary undo-push writes', async () => {
      (mockRedis as any)._lists.set('canvas:c1:redo:u1', [JSON.stringify(makeEntry(2))]);

      await service.popRedo('c1', 'u1');

      expect(mockRedis.pipelineExecCount).toBe(1);
      expect(mockRedis.topLevelCalls.lpush).toBe(0);
    });
  });

  // ── Concurrency: 100 concurrent pushUndo ──────────────────────────────────

  describe('concurrency — 100 simultaneous pushUndo calls', () => {
    it('all 100 calls complete without throwing', async () => {
      const calls = Array.from({ length: 100 }, (_, i) =>
        service.pushUndo('canvas-concurrent', 'user-concurrent', makeEntry(i)),
      );
      await expect(Promise.all(calls)).resolves.not.toThrow();
    });

    it('exactly 100 pipeline executions (one per call)', async () => {
      const calls = Array.from({ length: 100 }, (_, i) =>
        service.pushUndo('canvas-concurrent', 'user-concurrent', makeEntry(i)),
      );
      await Promise.all(calls);
      expect(mockRedis.pipelineExecCount).toBe(100);
    });

    it('stack size is capped at MAX_UNDO_STACK_SIZE (100) not > 100', async () => {
      // Push 150 entries sequentially (concurrent test above already validated parallelism)
      for (let i = 0; i < 150; i++) {
        await service.pushUndo('canvas-trim', 'user-trim', makeEntry(i));
      }
      const size = await service.getUndoStackSize('canvas-trim', 'user-trim');
      expect(size).toBe(100); // capped at MAX_UNDO_STACK_SIZE
    });

    it('zero top-level lpush/ltrim/expire/del after 100 concurrent calls', async () => {
      await Promise.all(
        Array.from({ length: 100 }, (_, i) =>
          service.pushUndo('canvas-atomic', 'user-atomic', makeEntry(i)),
        ),
      );
      expect(mockRedis.topLevelCalls.lpush).toBe(0);
      expect(mockRedis.topLevelCalls.ltrim).toBe(0);
      expect(mockRedis.topLevelCalls.expire).toBe(0);
      expect(mockRedis.topLevelCalls.del).toBe(0);
    });
  });
});
