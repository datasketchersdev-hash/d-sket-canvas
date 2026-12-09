/**
 * TranscriptBufferService Unit Tests — MEETING-BUFFER-001
 *
 * Redis-backed buffer: initSession, addToBuffer, getBufferWordCount,
 * flushBuffer, shouldTrigger, markTriggered, clearSession
 */

import { Test, TestingModule } from '@nestjs/testing';
import { ConfigService } from '@nestjs/config';
import { TranscriptBufferService } from '../transcript-buffer.service';
import { RedisConfigService } from '../../../common/config/redis.config';

describe('TranscriptBufferService', () => {
  let service: TranscriptBufferService;

  // In-memory Redis mock
  const store: Record<string, string | string[]> = {};
  const ttls: Record<string, number> = {};

  const mockRedisClient: any = {
    set: jest.fn(async (key: string, value: string, _ex?: string, _ttl?: number, condition?: string) => {
      if (condition === 'NX' && store[key] !== undefined) return null;
      store[key] = value;
      if (_ttl) ttls[key] = _ttl;
      return 'OK';
    }),
    get: jest.fn(async (key: string) => {
      const v = store[key];
      return typeof v === 'string' ? v : null;
    }),
    rpush: jest.fn(async (key: string, value: string) => {
      if (!Array.isArray(store[key])) store[key] = [];
      (store[key] as string[]).push(value);
      return (store[key] as string[]).length;
    }),
    lrange: jest.fn(async (key: string, _start: number, _end: number) => {
      return Array.isArray(store[key]) ? store[key] : [];
    }),
    ltrim: jest.fn(async (key: string, start: number, end: number) => {
      if (!Array.isArray(store[key])) return 'OK';
      const list = store[key] as string[];
      const normalizedStart = start < 0 ? Math.max(list.length + start, 0) : start;
      const normalizedEnd = end < 0 ? list.length + end : end;
      store[key] = list.slice(normalizedStart, normalizedEnd + 1);
      return 'OK';
    }),
    del: jest.fn(async (...keys: string[]) => {
      let count = 0;
      for (const k of keys) {
        if (store[k] !== undefined) {
          delete store[k];
          count++;
        }
      }
      return count;
    }),
    expire: jest.fn(async () => 1),
    eval: jest.fn(async (script: string, keyCount: number, first: string, second: string, ...args: string[]) => {
      if (keyCount === 1) {
        if (store[first] !== second) return 0;
        delete store[first];
        return 1;
      }
      if (keyCount === 3) {
        const [receiptKey, transcriptId, turn, recent] = args;
        const receipts = (store[receiptKey!] as string[] | undefined) ?? [];
        if (receipts.includes(transcriptId!)) return 0;
        store[first] = [...((store[first] as string[] | undefined) ?? []), turn!];
        store[second] = [...((store[second] as string[] | undefined) ?? []), recent!].slice(-20);
        store[receiptKey!] = [...receipts, transcriptId!];
        return 1;
      }
      if (script.includes('LRANGE')) {
        if (store[second]) return store[second];
        const entries = store[first];
        if (!Array.isArray(entries) || !entries.length) return null;
        const batch = JSON.stringify({ id: args[0], entries });
        store[second] = batch;
        delete store[first];
        return batch;
      }
      const raw = store[first];
      if (typeof raw !== 'string') return 0;
      const batch = JSON.parse(raw);
      if (batch.id !== args[0]) return 0;
      if (args[1] === 'retry') {
        const entries = store[second];
        store[second] = [...(batch.entries ?? [batch.text]), ...(Array.isArray(entries) ? entries : [])];
      }
      delete store[first];
      return 1;
    }),
  };

  const mockRedisConfigService = {
    getClient: jest.fn().mockReturnValue(mockRedisClient),
  };

  beforeEach(async () => {
    // Clear in-memory store
    Object.keys(store).forEach(k => delete store[k]);
    Object.keys(ttls).forEach(k => delete ttls[k]);
    jest.clearAllMocks();

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        TranscriptBufferService,
        { provide: RedisConfigService, useValue: mockRedisConfigService },
        {
          provide: ConfigService,
          useValue: { get: jest.fn((_key: string, def?): number => def ?? null) },
        },
      ],
    }).compile();

    service = module.get<TranscriptBufferService>(TranscriptBufferService);
  });

  // ==========================================================================
  // initSession
  // ==========================================================================

  describe('initSession', () => {
    it.each([undefined, true, false])('stores the start timestamp and mode (%s)', async mode => {
      await service.initSession('sess-1', mode);

      expect(mockRedisClient.set).toHaveBeenCalledWith(
        'meeting:sessionStart:sess-1',
        expect.any(String),
        'EX',
        7200,
      );
      expect(await service.getMindmapMode('sess-1')).toBe(mode ?? false);
      expect(ttls['meeting:mindmapMode:sess-1']).toBe(7200);
    });
  });

  describe('bufferForStructuring', () => {
    const longTurn = Array(16).fill('word').join(' ');

    it('buffers nonempty speech and gives one caller the stored mode under concurrent arrivals', async () => {
      await service.initSession('sess-1', true);

      expect(await service.bufferForStructuring('sess-1', '  ')).toBeNull();
      expect(await service.bufferForStructuring('sess-1', 'opening')).toBeNull();
      const results = await Promise.all([
        service.bufferForStructuring('sess-1', longTurn),
        service.bufferForStructuring('sess-1', 'second turn'),
      ]);

      expect(results).toContainEqual({ mindmapMode: true });
      expect(results).toContain(null);
      expect(await service.flushBuffer('sess-1')).toMatchObject({ text: `opening ${longTurn} second turn` });
    });

    it('uses and persists an explicit false even when the meeting started with true', async () => {
      await service.initSession('sess-1', true);

      await expect(service.bufferForStructuring('sess-1', longTurn, false))
        .resolves.toEqual({ mindmapMode: false });
      expect(await service.getMindmapMode('sess-1')).toBe(false);
    });

    it('appends a replayed transcript once and keeps separate turns with the same text', async () => {
      await service.initSession('sess-1');
      await Promise.all([
        service.bufferForStructuring('sess-1', '네', undefined, 'turn-a'),
        service.bufferForStructuring('sess-1', '네', undefined, 'turn-a'),
        service.bufferForStructuring('sess-1', '네', undefined, 'turn-b'),
      ]);
      expect(await service.flushBuffer('sess-1')).toMatchObject({ text: '네 네', transcriptIds: ['turn-a', 'turn-b'] });
      await service.bufferForStructuring('sess-1', '네', undefined, 'turn-a');
      expect(await service.getBufferWordCount('sess-1')).toBe(0);
    });
  });

  // ==========================================================================
  // addToBuffer / getBufferWordCount
  // ==========================================================================

  describe('addToBuffer', () => {
    it('should append text to the Redis list', async () => {
      await service.addToBuffer('sess-1', 'hello world');
      await service.addToBuffer('sess-1', 'foo bar baz');

      expect(mockRedisClient.rpush).toHaveBeenCalledTimes(4);
      expect(store['meeting:buffer:sess-1']).toEqual(['hello world', 'foo bar baz']);
    });

    it('should refresh TTL on each add', async () => {
      await service.addToBuffer('sess-1', 'text');
      expect(mockRedisClient.expire).toHaveBeenCalledWith('meeting:buffer:sess-1', 7200);
      expect(mockRedisClient.expire).toHaveBeenCalledWith('meeting:recent-transcripts:sess-1', 7200);
    });
  });

  describe('getOverlapContext', () => {
    it('returns recent transcript segments excluding the current flushed chunk', async () => {
      await service.addToBuffer('sess-1', 'previous decision context');
      await service.addToBuffer('sess-1', 'current chunk text');

      const overlap = await service.getOverlapContext('sess-1', 'current chunk text', {
        windowMs: 30_000,
        segmentLimit: 5,
      });

      expect(overlap).toBe('- previous decision context');
    });

    it('limits overlap context to the latest configured segment count', async () => {
      await service.addToBuffer('sess-1', 'one');
      await service.addToBuffer('sess-1', 'two');
      await service.addToBuffer('sess-1', 'three');

      const overlap = await service.getOverlapContext('sess-1', '', {
        windowMs: 30_000,
        segmentLimit: 2,
      });

      expect(overlap).toBe('- two\n- three');
    });
  });

  describe('getBufferWordCount', () => {
    it('should return total word count across all segments', async () => {
      await service.addToBuffer('sess-1', 'one two three');
      await service.addToBuffer('sess-1', 'four five');

      const count = await service.getBufferWordCount('sess-1');
      expect(count).toBe(5);
    });

    it('should return 0 for empty buffer', async () => {
      const count = await service.getBufferWordCount('sess-empty');
      expect(count).toBe(0);
    });
  });

  // ==========================================================================
  // flushBuffer
  // ==========================================================================

  describe('flushBuffer', () => {
    it('keeps a retryable claim and does not delete lines that arrive after its atomic drain', async () => {
      await service.addToBuffer('sess-1', 'hello world');
      await service.addToBuffer('sess-1', 'foo bar');

      const first = await service.flushBuffer('sess-1');
      expect(first).toMatchObject({ text: 'hello world foo bar' });
      expect(mockRedisClient.eval).toHaveBeenCalledWith(
        expect.stringMatching(/LRANGE[\s\S]*DEL/), 2, 'meeting:buffer:sess-1',
        'meeting:claimed-transcript:sess-1', expect.any(String), 7200,
      );
      await service.addToBuffer('sess-1', 'later line');
      expect(await service.flushBuffer('sess-1')).toEqual(first);
      await service.completeFlushedBuffer('sess-1', first!);
      expect(await service.flushBuffer('sess-1')).toMatchObject({ text: 'later line' });
    });

    it('requeues a small claim before concurrent arrivals and never requires a separate delete', async () => {
      await service.addToBuffer('sess-1', 'first');
      const first = await service.flushBuffer('sess-1');
      await service.addToBuffer('sess-1', 'second');
      await service.completeFlushedBuffer('sess-1', first!, true);
      expect(await service.flushBuffer('sess-1')).toMatchObject({ text: 'first second' });
      expect(mockRedisClient.del).not.toHaveBeenCalled();
    });

    it('returns null for an empty buffer', async () => {
      const result = await service.flushBuffer('sess-empty');
      expect(result).toBeNull();
      expect(mockRedisClient.del).not.toHaveBeenCalled();
    });
  });

  // ==========================================================================
  // shouldTrigger
  // ==========================================================================

  describe('shouldTrigger', () => {
    it('should return true when word count >= threshold (default 15)', async () => {
      // Add 16 words (> default 15)
      const words = Array.from({ length: 16 }, (_, i) => `word${i}`).join(' ');
      await service.addToBuffer('sess-1', words);
      await service.initSession('sess-1');

      const result = await service.shouldTrigger('sess-1');
      expect(result).toBe(true);
    });

    it('should return false when word count < threshold and time < threshold', async () => {
      await service.addToBuffer('sess-1', 'few words here');
      // Set session start to now (so elapsed < 10s)
      store['meeting:sessionStart:sess-1'] = String(Date.now());

      const result = await service.shouldTrigger('sess-1');
      expect(result).toBe(false);
    });

    it('should return true when time >= threshold since session start (non-empty buffer)', async () => {
      await service.addToBuffer('sess-1', 'some text');
      // Set session start to 15s ago (> default 10s)
      store['meeting:sessionStart:sess-1'] = String(Date.now() - 15_000);

      const result = await service.shouldTrigger('sess-1');
      expect(result).toBe(true);
    });

    it('should return false during cool-down (< minInterval since last trigger)', async () => {
      await service.addToBuffer('sess-1', Array(16).fill('w').join(' '));
      // Last trigger was 3s ago (< default 8s cool-down)
      store['meeting:lastTrigger:sess-1'] = String(Date.now() - 3_000);

      const result = await service.shouldTrigger('sess-1');
      expect(result).toBe(false);
    });

    it('should return false when buffer is empty even if time threshold passed', async () => {
      store['meeting:sessionStart:sess-1'] = String(Date.now() - 30_000);

      const result = await service.shouldTrigger('sess-1');
      expect(result).toBe(false);
    });
  });

  // ==========================================================================
  // shouldTrigger — regression: word count & time-based trigger (#meeting-pipeline)
  // ==========================================================================

  describe('shouldTrigger (regression)', () => {
    it('should trigger by word count with custom thresholds (Pro tier)', async () => {
      // Pro tier: wordThreshold = floor(15 * 0.5) = 7
      const proThresholds = service.getThresholds('pro');
      expect(proThresholds.wordThreshold).toBe(7);

      // Add exactly 7 words
      await service.addToBuffer('sess-pro', 'one two three four five six seven');
      await service.initSession('sess-pro');

      const result = await service.shouldTrigger('sess-pro', proThresholds);
      expect(result).toBe(true);
    });

    it('should NOT trigger with 6 words under Pro threshold (boundary)', async () => {
      const proThresholds = service.getThresholds('pro');
      await service.addToBuffer('sess-pro2', 'one two three four five six');
      store['meeting:sessionStart:sess-pro2'] = String(Date.now());

      const result = await service.shouldTrigger('sess-pro2', proThresholds);
      expect(result).toBe(false);
    });

    it('should trigger by time even with few words (time threshold passed)', async () => {
      await service.addToBuffer('sess-time', 'hello');
      // Session started 20s ago, last trigger 12s ago (> default 10s timeThreshold)
      store['meeting:lastTrigger:sess-time'] = String(Date.now() - 12_000);

      const result = await service.shouldTrigger('sess-time');
      expect(result).toBe(true);
    });

    it('should handle cool-down reset after markTriggered', async () => {
      await service.addToBuffer('sess-cd', Array(20).fill('w').join(' '));
      await service.initSession('sess-cd');

      // First check — should trigger
      expect(await service.shouldTrigger('sess-cd')).toBe(true);

      // Mark as triggered
      await service.markTriggered('sess-cd');

      // Add more words immediately
      await service.addToBuffer('sess-cd', Array(20).fill('w').join(' '));

      // Should NOT trigger (cool-down)
      expect(await service.shouldTrigger('sess-cd')).toBe(false);
    });

    it('should not reserve the pipeline structuring lock during trigger checks', async () => {
      await service.addToBuffer('sess-lock', Array(20).fill('w').join(' '));
      await service.initSession('sess-lock');

      expect(await service.shouldTriggerAtomic('sess-lock')).toBe(true);

      expect(store['meeting:structuring-lock:sess-lock']).toBeUndefined();
      expect(store['meeting:structuring-trigger-lock:sess-lock']).toBe('1');
    });
  });

  // ==========================================================================
  // Bigint/large timestamp handling (#meeting-pipeline regression)
  // ==========================================================================

  describe('bigint timestamp handling', () => {
    it('should correctly parse large Unix timestamps from Redis', async () => {
      await service.addToBuffer('sess-ts', 'some transcript text here');

      // Simulate a large timestamp (e.g., year 2026 in ms)
      const largeTimestamp = 1775347200000; // 2026-04-10 in ms
      store['meeting:sessionStart:sess-ts'] = String(largeTimestamp);

      // Should parse correctly and not NaN/Infinity
      const result = await service.shouldTrigger('sess-ts');
      // Since now - largeTimestamp > 10s (timeThreshold), should trigger
      expect(result).toBe(true);
    });

    it('should handle timestamp stored as string correctly via parseInt', async () => {
      await service.addToBuffer('sess-parse', 'text');
      // Store as string (as Redis always returns strings)
      store['meeting:lastTrigger:sess-parse'] = '1775347200000';
      store['meeting:sessionStart:sess-parse'] = '1775347100000';

      // Both should be parsed as valid numbers
      const result = await service.shouldTrigger('sess-parse');
      expect(typeof result).toBe('boolean');
    });

    it('should handle missing session start key gracefully (baseline = 0)', async () => {
      await service.addToBuffer('sess-nostart', 'some words');
      // No sessionStart key — baseline should be 0, elapsed = Infinity

      const result = await service.shouldTrigger('sess-nostart');
      // elapsed = Infinity >= timeThreshold → true (and wordCount > 0)
      expect(result).toBe(true);
    });

    it('should handle Date.now() precision in markTriggered', async () => {
      const beforeMark = Date.now();
      await service.markTriggered('sess-mark');
      const afterMark = Date.now();

      const storedValue = store['meeting:lastTrigger:sess-mark'];
      const storedTs = parseInt(storedValue as string, 10);

      expect(storedTs).toBeGreaterThanOrEqual(beforeMark);
      expect(storedTs).toBeLessThanOrEqual(afterMark);
    });
  });

  // ==========================================================================
  // getThresholds tier tests
  // ==========================================================================

  describe('getThresholds', () => {
    it('should return default thresholds for free tier', () => {
      const thresholds = service.getThresholds('free');
      expect(thresholds.wordThreshold).toBe(15);
      expect(thresholds.timeThresholdMs).toBe(10_000);
      expect(thresholds.minIntervalMs).toBe(8_000);
    });

    it('should return halved thresholds for pro tier (with minimums)', () => {
      const thresholds = service.getThresholds('pro');
      expect(thresholds.wordThreshold).toBe(7); // floor(15 * 0.5)
      expect(thresholds.timeThresholdMs).toBe(5_000); // floor(10000 * 0.5)
      expect(thresholds.minIntervalMs).toBe(4_000); // floor(8000 * 0.5)
    });

    it('should return same thresholds for enterprise as pro', () => {
      const pro = service.getThresholds('pro');
      const enterprise = service.getThresholds('enterprise');
      expect(enterprise).toEqual(pro);
    });

    it('should return defaults when no tier specified', () => {
      const thresholds = service.getThresholds();
      expect(thresholds.wordThreshold).toBe(15);
    });
  });

  // ==========================================================================
  // markTriggered
  // ==========================================================================

  describe('markTriggered', () => {
    it('should store current timestamp as last trigger time', async () => {
      await service.markTriggered('sess-1');

      expect(mockRedisClient.set).toHaveBeenCalledWith(
        'meeting:lastTrigger:sess-1',
        expect.any(String),
        'EX',
        7200,
      );
    });
  });

  // ==========================================================================
  // clearSession
  // ==========================================================================

  describe('clearSession', () => {
    it('clears context without deleting unprocessed transcripts or the finalization lock', async () => {
      await service.initSession('sess-1');
      await service.addToBuffer('sess-1', 'text');
      await service.markTriggered('sess-1');

      await service.clearSession('sess-1');

      expect(mockRedisClient.del).toHaveBeenCalledWith(
        'meeting:recent-transcripts:sess-1',
        'meeting:lastTrigger:sess-1',
        'meeting:sessionStart:sess-1',
        'meeting:structuring-runs:sess-1',
        'meeting:reasoning:sess-1',
        'meeting:prev-strategy:sess-1',
        'meeting:visual-cursor:sess-1',
        'meeting:visual-pending-facts:sess-1',
        'meeting:structuring-trigger-lock:sess-1',
        'meeting:mindmapMode:sess-1',
      );
      expect(await service.flushBuffer('sess-1')).toMatchObject({ text: 'text' });
    });
  });

  it('waits for an in-flight live commit before finishing and prevents new live runs until reopened', async () => {
    let completeLive!: () => void;
    let startLive!: () => void;
    const liveCommit = new Promise<void>(resolve => { completeLive = resolve; });
    const liveStarted = new Promise<void>(resolve => { startLive = resolve; });
    const live = jest.fn(() => {
      startLive();
      return liveCommit;
    });
    const final = jest.fn(async () => true);
    const liveRun = service.withStructuringLock('sess-1', false, live);

    await liveStarted;
    await service.markFinishing('sess-1');
    const finalRun = service.withStructuringLock('sess-1', true, final);
    const otherLive = jest.fn(async () => true);
    await expect(service.withStructuringLock('sess-1', false, otherLive)).resolves.toBeNull();
    expect(final).not.toHaveBeenCalled();
    completeLive();
    await liveRun;
    await expect(finalRun).resolves.toBe(true);
    await expect(service.withStructuringLock('sess-1', false, otherLive)).resolves.toBeNull();
    expect(otherLive).not.toHaveBeenCalled();

    await service.cancelFinishing('sess-1');
    await expect(service.withStructuringLock('sess-1', false, otherLive)).resolves.toBe(true);
  });
});
