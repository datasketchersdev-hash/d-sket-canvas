/**
 * TranscriptBufferService (#51 — Streaming Structuring)
 *
 * Redis-backed buffer for accumulating STT transcript segments before
 * triggering AI structuring. Uses ioredis via RedisConfigService.
 *
 * Keys:
 *   meeting:buffer:{sessionId}      — Redis LIST of text segments
 *   meeting:lastTrigger:{sessionId} — Unix timestamp (ms) of last structuring trigger
 *   meeting:sessionStart:{sessionId} — Unix timestamp (ms) of session start
 *
 * Trigger rules (configurable via env):
 *   - WORD_THRESHOLD+ words in buffer, OR
 *   - TIME_THRESHOLD+ seconds since last trigger (or session start)
 *   - Minimum cool-down: MIN_INTERVAL between structuring calls
 *
 * Environment variables:
 *   STRUCTURING_WORD_THRESHOLD — word count trigger (default: 15)
 *   STRUCTURING_TIME_THRESHOLD — time trigger in seconds (default: 10)
 *   STRUCTURING_MIN_INTERVAL   — cool-down in seconds (default: 8)
 */

import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { randomUUID } from 'node:crypto';
import { setTimeout as delay } from 'node:timers/promises';
import { RedisConfigService } from '../../common/config/redis.config';

/** Redis key prefix helpers */
const bufferKey = (sessionId: string): string => `meeting:buffer:${sessionId}`;
const claimedBufferKey = (sessionId: string): string => `meeting:claimed-transcript:${sessionId}`;
const finishingKey = (sessionId: string): string => `meeting:structure-finishing:${sessionId}`;
const recentTranscriptKey = (sessionId: string): string => `meeting:recent-transcripts:${sessionId}`;
const receivedTranscriptKey = (sessionId: string): string => `meeting:received-transcripts:${sessionId}`;
const lastTriggerKey = (sessionId: string): string => `meeting:lastTrigger:${sessionId}`;
const sessionStartKey = (sessionId: string): string => `meeting:sessionStart:${sessionId}`;
const mindmapModeKey = (sessionId: string): string => `meeting:mindmapMode:${sessionId}`;

/** Pipeline context keys — mirrors meeting-structuring-pipeline.service.ts */
const structuringRunsKey = (sessionId: string): string => `meeting:structuring-runs:${sessionId}`;
const reasoningHistoryKey = (sessionId: string): string => `meeting:reasoning:${sessionId}`;
const previousStrategyKey = (sessionId: string): string => `meeting:prev-strategy:${sessionId}`;
const visualCommitCursorKey = (sessionId: string): string => `meeting:visual-cursor:${sessionId}`;
const visualPendingFactsKey = (sessionId: string): string => `meeting:visual-pending-facts:${sessionId}`;
const structuringLockKey = (sessionId: string): string => `meeting:structuring-lock:${sessionId}`;
const structuringTriggerLockKey = (sessionId: string): string =>
  `meeting:structuring-trigger-lock:${sessionId}`;

/** TTL for buffer keys (2 hours) — safety net for orphaned sessions */
const KEY_TTL_SECONDS = 7_200;
const TRANSCRIPT_RECEIPT_TTL_SECONDS = 24 * 60 * 60;
const LOCK_TTL_SECONDS = 300;
const END_LOCK_WAIT_MS = 15_000;

export interface BufferedTranscripts {
  id: string;
  text: string;
  transcriptIds?: string[];
}

// Older queues contain plain text and older claims contain a single joined text.
function readEntry(raw: string): { text: string; transcriptId?: string } {
  if (raw.startsWith('\u001e')) {
    try {
      const entry = JSON.parse(raw.slice(1));
      if (typeof entry.text === 'string' && typeof entry.transcriptId === 'string') return entry;
    } catch { /* An older plain-text entry can start with the separator. */ }
  }
  return { text: raw };
}

const APPEND_SAVED_TRANSCRIPT = `
if redis.call('SISMEMBER', KEYS[3], ARGV[1]) == 1 then return 0 end
redis.call('RPUSH', KEYS[1], ARGV[2])
redis.call('EXPIRE', KEYS[1], ARGV[4])
redis.call('RPUSH', KEYS[2], ARGV[3])
redis.call('LTRIM', KEYS[2], -20, -1)
redis.call('EXPIRE', KEYS[2], ARGV[4])
redis.call('SADD', KEYS[3], ARGV[1])
redis.call('EXPIRE', KEYS[3], ARGV[5])
return 1`;

const CLAIM_TRANSCRIPTS = `
local previous = redis.call('GET', KEYS[2])
if previous then return previous end
local entries = redis.call('LRANGE', KEYS[1], 0, -1)
if #entries == 0 then return nil end
local batch = cjson.encode({ id = ARGV[1], entries = entries })
redis.call('SET', KEYS[2], batch, 'EX', ARGV[2])
redis.call('DEL', KEYS[1])
return batch`;

const COMPLETE_TRANSCRIPTS = `
local raw = redis.call('GET', KEYS[1])
if not raw then return 0 end
local batch = cjson.decode(raw)
if batch.id ~= ARGV[1] then return 0 end
if ARGV[2] == 'retry' then
  if batch.entries then
    for i = #batch.entries, 1, -1 do redis.call('LPUSH', KEYS[2], batch.entries[i]) end
  else
    redis.call('LPUSH', KEYS[2], batch.text)
  end
  redis.call('EXPIRE', KEYS[2], ARGV[3])
end
return redis.call('DEL', KEYS[1])`;

const RELEASE_STRUCTURING_LOCK = `
if redis.call('GET', KEYS[1]) ~= ARGV[1] then return 0 end
return redis.call('DEL', KEYS[1])`;

/**
 * Structuring trigger thresholds — configurable per tier.
 */
export interface StructuringThresholds {
  wordThreshold: number;
  timeThresholdMs: number;
  minIntervalMs: number;
}

export interface OverlapContextPolicy {
  windowMs: number;
  segmentLimit: number;
}

@Injectable()
export class TranscriptBufferService {
  private readonly logger = new Logger(TranscriptBufferService.name);

  /** Default thresholds (loaded from env on init) */
  private readonly defaults: StructuringThresholds;

  constructor(
    private readonly redisConfigService: RedisConfigService,
    private readonly configService: ConfigService,
  ) {
    this.defaults = {
      wordThreshold: this.configService.get<number>('STRUCTURING_WORD_THRESHOLD', 15),
      timeThresholdMs: this.configService.get<number>('STRUCTURING_TIME_THRESHOLD', 10) * 1000,
      minIntervalMs: this.configService.get<number>('STRUCTURING_MIN_INTERVAL', 8) * 1000,
    };

    this.logger.log(
      `TranscriptBufferService: wordThreshold=${this.defaults.wordThreshold}, ` +
        `timeThreshold=${this.defaults.timeThresholdMs}ms, minInterval=${this.defaults.minIntervalMs}ms`,
    );
  }

  /**
   * #51: Get thresholds for a given plan tier.
   * Pro users get faster structuring intervals.
   */
  getThresholds(planTier?: 'free' | 'pro' | 'enterprise'): StructuringThresholds {
    if (planTier === 'pro' || planTier === 'enterprise') {
      return {
        wordThreshold: Math.max(5, Math.floor(this.defaults.wordThreshold * 0.5)),
        timeThresholdMs: Math.max(3000, Math.floor(this.defaults.timeThresholdMs * 0.5)),
        minIntervalMs: Math.max(3000, Math.floor(this.defaults.minIntervalMs * 0.5)),
      };
    }
    return this.defaults;
  }

  /**
   * Phase 3-A: Adaptive thresholds based on structuring run index.
   * - runIndex 0: Fast trigger (10 words, 5s) — capture the big picture quickly
   * - runIndex 1-2: Default thresholds — normal pacing
   * - runIndex 3+: Slow trigger (25 words, 20s) — only trigger on substantial new content
   */
  getAdaptiveThresholds(runIndex: number): StructuringThresholds {
    const v2Enabled = this.configService.get<string>('STRUCTURING_V2_ENABLED', 'true') === 'true';
    if (!v2Enabled) return this.defaults;

    if (runIndex === 0) {
      return { wordThreshold: 10, timeThresholdMs: 5_000, minIntervalMs: 3_000 };
    }
    if (runIndex < 3) {
      return this.defaults;
    }
    return { wordThreshold: 25, timeThresholdMs: 20_000, minIntervalMs: 15_000 };
  }

  // ============================================================================
  // Public API
  // ============================================================================

  async initSession(sessionId: string, mindmapMode = false): Promise<void> {
    const redis = this.redisConfigService.getClient();
    await redis.set(sessionStartKey(sessionId), String(Date.now()), 'EX', KEY_TTL_SECONDS);
    this.logger.debug(`[${sessionId}] session initialized`);
    await this.setMindmapMode(sessionId, mindmapMode);
  }

  /** Buffer a saved transcript and return the mode only for the caller that may start structuring. */
  async bufferForStructuring(
    sessionId: string,
    text: string,
    mindmapMode?: boolean,
    transcriptId?: string,
  ): Promise<{ mindmapMode: boolean } | null> {
    if (mindmapMode !== undefined) {
      await this.setMindmapMode(sessionId, mindmapMode);
    }
    if (!text?.trim()) return null;

    const mode = mindmapMode ?? (await this.getMindmapMode(sessionId));
    await this.addToBuffer(sessionId, text, transcriptId);
    const shouldTrigger = await this.shouldTriggerAtomic(sessionId);
    return shouldTrigger ? { mindmapMode: mode } : null;
  }

  async addToBuffer(sessionId: string, text: string, transcriptId?: string): Promise<void> {
    const redis = this.redisConfigService.getClient();
    const key = bufferKey(sessionId);
    const recentKey = recentTranscriptKey(sessionId);
    const recentEntry = JSON.stringify({ text, at: Date.now() });
    if (transcriptId) {
      await redis.eval(
        APPEND_SAVED_TRANSCRIPT, 3, key, recentKey, receivedTranscriptKey(sessionId),
        transcriptId, '\u001e' + JSON.stringify({ transcriptId, text }), recentEntry, KEY_TTL_SECONDS, TRANSCRIPT_RECEIPT_TTL_SECONDS,
      );
      return;
    }
    await redis.rpush(key, text);
    await redis.expire(key, KEY_TTL_SECONDS);
    await redis.rpush(recentKey, recentEntry);
    await redis.ltrim(recentKey, -20, -1);
    await redis.expire(recentKey, KEY_TTL_SECONDS);
    this.logger.debug(`[${sessionId}] buffer += ${text.split(/\s+/).length} words`);
  }

  async getOverlapContext(
    sessionId: string,
    currentChunk: string,
    policy: OverlapContextPolicy,
  ): Promise<string | undefined> {
    const redis = this.redisConfigService.getClient();
    const rawSegments = await redis.lrange(recentTranscriptKey(sessionId), 0, -1);
    const cutoffMs = Date.now() - policy.windowMs;
    const currentText = currentChunk.trim();
    const segments = rawSegments
      .map((raw): { text: string; at: number } | null => {
        try {
          const parsed = JSON.parse(raw) as { text?: unknown; at?: unknown };
          const text = typeof parsed.text === 'string' ? parsed.text.trim() : '';
          const at = typeof parsed.at === 'number' ? parsed.at : 0;
          return text ? { text, at } : null;
        } catch {
          return null;
        }
      })
      .filter((segment): segment is { text: string; at: number } => {
        if (!segment) return false;
        if (segment.at < cutoffMs) return false;
        return !currentText.includes(segment.text);
      })
      .slice(-policy.segmentLimit);

    if (segments.length === 0) return undefined;
    return segments.map(segment => `- ${segment.text}`).join('\n');
  }

  async getBufferWordCount(sessionId: string): Promise<number> {
    const redis = this.redisConfigService.getClient();
    const segments = await redis.lrange(bufferKey(sessionId), 0, -1);
    return segments.reduce((sum, seg) => sum + this.countWords(readEntry(seg).text), 0);
  }

  /** Move queued data into a retryable claim without deleting any later arrivals. */
  async flushBuffer(sessionId: string): Promise<BufferedTranscripts | null> {
    const redis = this.redisConfigService.getClient();
    const raw = await redis.eval(
      CLAIM_TRANSCRIPTS, 2, bufferKey(sessionId), claimedBufferKey(sessionId), randomUUID(), KEY_TTL_SECONDS,
    );
    if (typeof raw !== 'string') return null;
    const batch = JSON.parse(raw) as BufferedTranscripts & { entries?: string[] };
    if (!batch.entries) return { id: batch.id, text: batch.text.trim() };
    const entries = batch.entries.map(readEntry);
    const transcriptIds = entries.flatMap(entry => entry.transcriptId ? [entry.transcriptId] : []);
    return {
      id: batch.id, text: entries.map(entry => entry.text).join(' ').trim(),
      ...(transcriptIds.length ? { transcriptIds } : {}),
    };
  }

  async completeFlushedBuffer(sessionId: string, batch: BufferedTranscripts, retry = false): Promise<void> {
    const redis = this.redisConfigService.getClient();
    await redis.eval(
      COMPLETE_TRANSCRIPTS, 2, claimedBufferKey(sessionId), bufferKey(sessionId),
      batch.id, retry ? 'retry' : 'done', KEY_TTL_SECONDS,
    );
  }

  async markFinishing(sessionId: string): Promise<void> {
    await this.redisConfigService.getClient().set(finishingKey(sessionId), '1', 'EX', KEY_TTL_SECONDS);
  }

  async cancelFinishing(sessionId: string): Promise<void> {
    await this.redisConfigService.getClient().del(finishingKey(sessionId));
  }

  async withStructuringLock<T>(sessionId: string, final: boolean, work: () => Promise<T>): Promise<T | null> {
    const redis = this.redisConfigService.getClient();
    const lock = structuringLockKey(sessionId);
    const owner = randomUUID();
    const deadline = Date.now() + END_LOCK_WAIT_MS;
    while ((await redis.set(lock, owner, 'EX', LOCK_TTL_SECONDS, 'NX')) !== 'OK') {
      if (!final || Date.now() >= deadline) return null;
      await delay(100);
    }
    try {
      if (!final && await redis.get(finishingKey(sessionId))) return null;
      return await work();
    } finally {
      await redis.eval(RELEASE_STRUCTURING_LOCK, 1, lock, owner).catch(error => {
        this.logger.warn(`[${sessionId}] Could not release the structuring lock: ${String(error)}`);
      });
    }
  }

  /**
   * Decide whether a structuring run should be triggered.
   * Accepts optional thresholds for tier-based customisation.
   */
  async shouldTrigger(sessionId: string, thresholds?: StructuringThresholds): Promise<boolean> {
    const { wordThreshold, timeThresholdMs, minIntervalMs } = thresholds ?? this.defaults;
    const redis = this.redisConfigService.getClient();
    const now = Date.now();

    const lastTriggerRaw = await redis.get(lastTriggerKey(sessionId));
    let baselineMs: number;
    if (lastTriggerRaw) {
      baselineMs = parseInt(lastTriggerRaw, 10);
    } else {
      const sessionStartRaw = await redis.get(sessionStartKey(sessionId));
      baselineMs = sessionStartRaw ? parseInt(sessionStartRaw, 10) : 0;
    }

    const elapsed = baselineMs > 0 ? now - baselineMs : Infinity;

    // Cool-down check
    if (lastTriggerRaw && elapsed < minIntervalMs) {
      this.logger.debug(
        `[${sessionId}] shouldTrigger=false (cool-down: ${elapsed}ms < ${minIntervalMs}ms)`,
      );
      return false;
    }

    const wordCount = await this.getBufferWordCount(sessionId);
    if (wordCount === 0) return false;

    const byWords = wordCount >= wordThreshold;
    const byTime = elapsed >= timeThresholdMs;

    const trigger = byWords || byTime;
    this.logger.debug(
      `[${sessionId}] shouldTrigger=${trigger} (words=${wordCount}/${wordThreshold}, elapsed=${elapsed}ms/${timeThresholdMs}ms)`,
    );
    return trigger;
  }

  async markTriggered(sessionId: string): Promise<void> {
    const redis = this.redisConfigService.getClient();
    await redis.set(lastTriggerKey(sessionId), String(Date.now()), 'EX', KEY_TTL_SECONDS);
  }

  /**
   * #278: Atomic check-and-mark to prevent race between shouldTrigger and markTriggered.
   * Uses Redis SET NX (set-if-not-exists) on a short-lived lock key so only one caller
   * wins when concurrent STT chunks arrive simultaneously.
   *
   * Returns true if trigger conditions are met AND this caller acquired the lock.
   * Callers must still call markTriggered() after processing to record the trigger timestamp.
   */
  async shouldTriggerAtomic(
    sessionId: string,
    thresholds?: StructuringThresholds,
  ): Promise<boolean> {
    const shouldFire = await this.shouldTrigger(sessionId, thresholds);
    if (!shouldFire) return false;

    // Acquire a short-lived lock (~minInterval) so only one concurrent caller proceeds
    const { minIntervalMs } = thresholds ?? this.defaults;
    const lockTtlSeconds = Math.ceil(minIntervalMs / 1000);
    const redis = this.redisConfigService.getClient();
    const lockKey = structuringTriggerLockKey(sessionId);

    // SET lock NX EX ttl — returns 'OK' only if key did not exist
    const acquired = await redis.set(lockKey, '1', 'EX', lockTtlSeconds, 'NX');
    if (acquired !== 'OK') {
      this.logger.debug(`[${sessionId}] shouldTriggerAtomic=false (lock held by another caller)`);
      return false;
    }

    // Lock acquired — caller must call markTriggered() after processing
    return true;
  }

  /** Returns the Unix timestamp (ms) of the last structuring trigger, or null if never triggered. */
  async getLastTriggerMs(sessionId: string): Promise<number | null> {
    const redis = this.redisConfigService.getClient();
    const raw = await redis.get(lastTriggerKey(sessionId));
    return raw ? parseInt(raw, 10) : null;
  }

  async setMindmapMode(sessionId: string, mindmapMode: boolean): Promise<void> {
    const redis = this.redisConfigService.getClient();
    await redis.set(mindmapModeKey(sessionId), mindmapMode ? '1' : '0', 'EX', KEY_TTL_SECONDS);
    this.logger.debug(`[${sessionId}] mindmapMode=${mindmapMode}`);
  }

  async getMindmapMode(sessionId: string): Promise<boolean> {
    const redis = this.redisConfigService.getClient();
    const raw = await redis.get(mindmapModeKey(sessionId));
    return raw === '1';
  }

  async clearSession(sessionId: string): Promise<void> {
    const redis = this.redisConfigService.getClient();
    // Claims are removed only by acknowledgement. Do not erase arrivals or release another worker's lock here.
    await redis.del(
      recentTranscriptKey(sessionId),
      lastTriggerKey(sessionId),
      sessionStartKey(sessionId),
      // Pipeline context keys (set by MeetingStructuringPipelineService)
      structuringRunsKey(sessionId),
      reasoningHistoryKey(sessionId),
      previousStrategyKey(sessionId),
      visualCommitCursorKey(sessionId),
      visualPendingFactsKey(sessionId),
      structuringTriggerLockKey(sessionId),
      mindmapModeKey(sessionId),
    );
    this.logger.debug(`[${sessionId}] structuring context cleared`);
  }

  // ============================================================================
  // Private helpers
  // ============================================================================

  private countWords(text: string): number {
    return text.trim().split(/\s+/).filter(Boolean).length;
  }
}
