/**
 * Undo Stack Service
 *
 * Manages per-user undo/redo stacks using Redis for real-time collaboration.
 * Each user maintains their own undo/redo history for operations they performed.
 *
 * #1168 — Dual-write (Redis + DB) and DB fallback for 24h+ undo:
 *   - pushUndo / pushRedo write to Redis AND to undo_stack_entries (non-fatal).
 *   - popUndo falls back to DB when Redis list is empty (TTL expired).
 *   - Entries are retained in DB for DB_EXPIRE_DAYS (60 days).
 */

import { Injectable, Logger } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository, LessThan } from 'typeorm';
import Redis from 'ioredis';
import { RedisConfigService } from '../common/config/redis.config';
import { Operation } from '../gateways/dto';
import { UndoStackEntry, UndoStackEntryType } from '../entities/undo-stack-entry.entity';

/**
 * Undo operation entry stored in Redis
 */
export interface UndoOperationEntry {
  /** The operation that was performed */
  operation: Operation;
  /** The inverse operation to apply for undo */
  inverseOperation: Operation;
  /** The canvas version before this operation */
  previousVersion: number;
  /** The canvas version after this operation */
  newVersion: number;
  /** Timestamp when the operation was performed */
  timestamp: number;
  /** Brief description of the operation */
  description?: string;
}

@Injectable()
export class UndoStackService {
  private readonly logger = new Logger(UndoStackService.name);
  private readonly redis: Redis;

  // Configuration
  private readonly MAX_UNDO_STACK_SIZE = 100;
  private readonly STACK_TTL_SECONDS = 86400; // 24 hours

  // #1168: DB-backed persistence settings
  /** How long DB undo entries are retained before the cleanup cron deletes them */
  static readonly DB_EXPIRE_DAYS = 60;

  constructor(
    private readonly redisConfigService: RedisConfigService,
    @InjectRepository(UndoStackEntry)
    private readonly undoEntryRepo: Repository<UndoStackEntry>,
  ) {
    this.redis = this.redisConfigService.getClient();
  }

  // ============================================================================
  // Key Generation
  // ============================================================================

  /**
   * Get Redis key for user's undo stack
   */
  private getUndoKey(canvasId: string, userId: string): string {
    return `canvas:${canvasId}:undo:${userId}`;
  }

  /**
   * Get Redis key for user's redo stack
   */
  private getRedoKey(canvasId: string, userId: string): string {
    return `canvas:${canvasId}:redo:${userId}`;
  }

  // ============================================================================
  // Undo Stack Operations
  // ============================================================================

  /**
   * Push an operation onto the undo stack.
   *
   * #1165: All four Redis writes (lpush, ltrim, expire, del-redo) are now
   * executed as a single atomic pipeline.
   *
   * #1168: Also persists to DB (non-fatal) for 24h+ undo fallback.
   * Clears redo entries in DB (mirrors Redis del-redo behaviour).
   */
  async pushUndo(canvasId: string, userId: string, entry: UndoOperationEntry): Promise<void> {
    const undoKey = this.getUndoKey(canvasId, userId);
    const redoKey = this.getRedoKey(canvasId, userId);

    try {
      await this.redis
        .pipeline()
        .lpush(undoKey, JSON.stringify(entry))
        .ltrim(undoKey, 0, this.MAX_UNDO_STACK_SIZE - 1)
        .expire(undoKey, this.STACK_TTL_SECONDS)
        .del(redoKey) // clear redo on new operation (standard undo/redo behaviour)
        .exec();

      this.logger.debug(`Pushed undo entry for user ${userId} on canvas ${canvasId}`);
    } catch (error) {
      this.logger.error(`Error pushing undo entry: ${error}`);
      throw error;
    }

    // #1168: Dual-write to DB — non-fatal
    try {
      await this.persistEntryToDb(canvasId, userId, 'undo', entry);
      // Mirror Redis: clear redo entries in DB when a new operation is pushed
      await this.undoEntryRepo.delete({ canvasId, userId, stackType: 'redo' });
    } catch (err) {
      this.logger.error(
        `[#1168] pushUndo: DB persist failed (non-fatal): ${err instanceof Error ? err.message : String(err)}`,
      );
    }
  }

  /**
   * Pop the most recent operation from the undo stack.
   * Returns null if both Redis and DB are empty.
   *
   * #1168: Falls back to DB when Redis returns null (TTL expired after 24h).
   * The popped DB entry is re-persisted as 'redo' so subsequent redo is possible.
   */
  async popUndo(canvasId: string, userId: string): Promise<UndoOperationEntry | null> {
    const undoKey = this.getUndoKey(canvasId, userId);
    const redoKey = this.getRedoKey(canvasId, userId);

    try {
      // Pop from undo stack
      const entry = await this.redis.lpop(undoKey);

      if (entry) {
        // Type assertion is safe - Redis data was stored as UndoOperationEntry
        const parsed = JSON.parse(entry) as UndoOperationEntry;

        // #1165: Atomic pipeline for the push-to-redo writes
        await this.redis
          .pipeline()
          .lpush(redoKey, entry)
          .ltrim(redoKey, 0, this.MAX_UNDO_STACK_SIZE - 1)
          .expire(redoKey, this.STACK_TTL_SECONDS)
          .exec();

        this.logger.debug(`Popped undo entry for user ${userId} on canvas ${canvasId}`);
        return parsed;
      }

      // #1168: Redis is empty (TTL expired) — try DB fallback
      return this.popUndoFromDb(canvasId, userId);
    } catch (error) {
      this.logger.error(`Error popping undo entry: ${error}`);
      throw error;
    }
  }

  /**
   * DB fallback for popUndo: fetch and remove the most recent undo entry
   * from `undo_stack_entries`, then persist it as 'redo' for subsequent redo.
   *
   * #1168: Called when Redis list is empty after 24h TTL expiry.
   * Returns null if no DB entry exists.
   */
  private async popUndoFromDb(
    canvasId: string,
    userId: string,
  ): Promise<UndoOperationEntry | null> {
    try {
      const dbEntry = await this.undoEntryRepo.findOne({
        where: { canvasId, userId, stackType: 'undo' },
        order: { createdAt: 'DESC' },
      });

      if (!dbEntry) {
        return null;
      }

      // Move this entry to redo in DB (delete undo, insert redo)
      await this.undoEntryRepo.delete(dbEntry.id);
      const parsed = dbEntry.entryData as unknown as UndoOperationEntry;
      await this.persistEntryToDb(canvasId, userId, 'redo', parsed);

      this.logger.log(`[#1168] DB fallback popUndo: canvas=${canvasId} user=${userId}`);
      return parsed;
    } catch (err) {
      this.logger.error(
        `[#1168] popUndoFromDb failed (non-fatal): ${err instanceof Error ? err.message : String(err)}`,
      );
      return null;
    }
  }

  /**
   * Peek at the most recent operation without removing it
   */
  async peekUndo(canvasId: string, userId: string): Promise<UndoOperationEntry | null> {
    const key = this.getUndoKey(canvasId, userId);

    try {
      const entries = await this.redis.lrange(key, 0, 0);

      if (entries.length === 0) {
        return null;
      }

      // Type assertion is safe - Redis data was stored as UndoOperationEntry
      return entries[0] ? (JSON.parse(entries[0]) as UndoOperationEntry) : null;
    } catch (error) {
      this.logger.error(`Error peeking undo entry: ${error}`);
      throw error;
    }
  }

  // ============================================================================
  // Redo Stack Operations
  // ============================================================================

  /**
   * Pop the most recent operation from the redo stack
   * Returns null if stack is empty
   */
  async popRedo(canvasId: string, userId: string): Promise<UndoOperationEntry | null> {
    const redoKey = this.getRedoKey(canvasId, userId);
    const undoKey = this.getUndoKey(canvasId, userId);

    try {
      // Pop from redo stack
      const entry = await this.redis.lpop(redoKey);

      if (!entry) {
        return null;
      }

      // Type assertion is safe - Redis data was stored as UndoOperationEntry
      const parsed = JSON.parse(entry) as UndoOperationEntry;

      // #1165: Atomic pipeline for the push-back-to-undo writes
      await this.redis
        .pipeline()
        .lpush(undoKey, entry)
        .ltrim(undoKey, 0, this.MAX_UNDO_STACK_SIZE - 1)
        .expire(undoKey, this.STACK_TTL_SECONDS)
        .exec();

      this.logger.debug(`Popped redo entry for user ${userId} on canvas ${canvasId}`);

      return parsed;
    } catch (error) {
      this.logger.error(`Error popping redo entry: ${error}`);
      throw error;
    }
  }

  /**
   * Peek at the most recent redo operation without removing it
   */
  async peekRedo(canvasId: string, userId: string): Promise<UndoOperationEntry | null> {
    const key = this.getRedoKey(canvasId, userId);

    try {
      const entries = await this.redis.lrange(key, 0, 0);

      if (entries.length === 0) {
        return null;
      }

      // Type assertion is safe - Redis data was stored as UndoOperationEntry
      return entries[0] ? (JSON.parse(entries[0]) as UndoOperationEntry) : null;
    } catch (error) {
      this.logger.error(`Error peeking redo entry: ${error}`);
      throw error;
    }
  }

  /**
   * Push an operation back onto the redo stack (used to restore entry on failed redo)
   * #1063: Mirrors pushUndo but targets the redo key without clearing anything
   */
  async pushRedo(canvasId: string, userId: string, entry: UndoOperationEntry): Promise<void> {
    const key = this.getRedoKey(canvasId, userId);
    try {
      // #1165: Atomic pipeline — mirrors pushUndo atomicity
      await this.redis
        .pipeline()
        .lpush(key, JSON.stringify(entry))
        .ltrim(key, 0, this.MAX_UNDO_STACK_SIZE - 1)
        .expire(key, this.STACK_TTL_SECONDS)
        .exec();
      this.logger.debug(`Pushed redo entry for user ${userId} on canvas ${canvasId}`);
    } catch (error) {
      this.logger.error(`Error pushing redo entry: ${error}`);
      throw error;
    }
  }

  // ============================================================================
  // Stack Status
  // ============================================================================

  /**
   * Check if user can undo on this canvas
   */
  async canUndo(canvasId: string, userId: string): Promise<boolean> {
    const key = this.getUndoKey(canvasId, userId);

    try {
      const length = await this.redis.llen(key);
      return length > 0;
    } catch (error) {
      this.logger.error(`Error checking canUndo: ${error}`);
      return false;
    }
  }

  /**
   * Check if user can redo on this canvas
   */
  async canRedo(canvasId: string, userId: string): Promise<boolean> {
    const key = this.getRedoKey(canvasId, userId);

    try {
      const length = await this.redis.llen(key);
      return length > 0;
    } catch (error) {
      this.logger.error(`Error checking canRedo: ${error}`);
      return false;
    }
  }

  /**
   * Get the size of the undo stack
   */
  async getUndoStackSize(canvasId: string, userId: string): Promise<number> {
    const key = this.getUndoKey(canvasId, userId);

    try {
      return await this.redis.llen(key);
    } catch (error) {
      this.logger.error(`Error getting undo stack size: ${error}`);
      return 0;
    }
  }

  /**
   * Get the size of the redo stack
   */
  async getRedoStackSize(canvasId: string, userId: string): Promise<number> {
    const key = this.getRedoKey(canvasId, userId);

    try {
      return await this.redis.llen(key);
    } catch (error) {
      this.logger.error(`Error getting redo stack size: ${error}`);
      return 0;
    }
  }

  // ============================================================================
  // Stack Management
  // ============================================================================

  /**
   * Clear the redo stack (called when new operation is performed)
   */
  async clearRedoStack(canvasId: string, userId: string): Promise<void> {
    const key = this.getRedoKey(canvasId, userId);

    try {
      await this.redis.del(key);
      this.logger.debug(`Cleared redo stack for user ${userId} on canvas ${canvasId}`);
    } catch (error) {
      this.logger.error(`Error clearing redo stack: ${error}`);
    }
  }

  /**
   * Clear both undo and redo stacks for a user
   */
  async clearAllStacks(canvasId: string, userId: string): Promise<void> {
    const undoKey = this.getUndoKey(canvasId, userId);
    const redoKey = this.getRedoKey(canvasId, userId);

    try {
      await this.redis.del(undoKey, redoKey);
      this.logger.debug(`Cleared all stacks for user ${userId} on canvas ${canvasId}`);
    } catch (error) {
      this.logger.error(`Error clearing all stacks: ${error}`);
    }
  }

  /**
   * Clear all undo/redo stacks for a canvas (e.g., on restore)
   */
  async clearCanvasStacks(canvasId: string): Promise<void> {
    try {
      // Find all keys for this canvas
      const pattern = `canvas:${canvasId}:undo:*`;
      const redoPattern = `canvas:${canvasId}:redo:*`;

      const undoKeys = await this.scanKeys(pattern);
      const redoKeys = await this.scanKeys(redoPattern);

      const allKeys = [...undoKeys, ...redoKeys];

      if (allKeys.length > 0) {
        await this.redis.del(...allKeys);
        this.logger.debug(`Cleared ${allKeys.length} stacks for canvas ${canvasId}`);
      }
    } catch (error) {
      this.logger.error(`Error clearing canvas stacks: ${error}`);
    }
  }

  /**
   * Get all entries in the undo stack (for debugging or inspection)
   */
  async getUndoStack(
    canvasId: string,
    userId: string,
    limit: number = 10,
  ): Promise<UndoOperationEntry[]> {
    const key = this.getUndoKey(canvasId, userId);

    try {
      const entries = await this.redis.lrange(key, 0, limit - 1);
      // Type assertion is safe - Redis data was stored as UndoOperationEntry
      return entries.map(entry => JSON.parse(entry) as UndoOperationEntry);
    } catch (error) {
      this.logger.error(`Error getting undo stack: ${error}`);
      return [];
    }
  }

  /**
   * Get all entries in the redo stack (for debugging or inspection)
   */
  async getRedoStack(
    canvasId: string,
    userId: string,
    limit: number = 10,
  ): Promise<UndoOperationEntry[]> {
    const key = this.getRedoKey(canvasId, userId);

    try {
      const entries = await this.redis.lrange(key, 0, limit - 1);
      // Type assertion is safe - Redis data was stored as UndoOperationEntry
      return entries.map(entry => JSON.parse(entry) as UndoOperationEntry);
    } catch (error) {
      this.logger.error(`Error getting redo stack: ${error}`);
      return [];
    }
  }

  // ============================================================================
  // Helper Methods
  // ============================================================================

  /**
   * Persist a single undo/redo entry to `undo_stack_entries` (#1168).
   * expiresAt = now + DB_EXPIRE_DAYS.  Throws on DB error (caller decides fate).
   */
  private async persistEntryToDb(
    canvasId: string,
    userId: string,
    stackType: UndoStackEntryType,
    entry: UndoOperationEntry,
  ): Promise<void> {
    const expiresAt = new Date();
    expiresAt.setDate(expiresAt.getDate() + UndoStackService.DB_EXPIRE_DAYS);

    const row = this.undoEntryRepo.create({
      canvasId,
      userId,
      stackType,
      entryData: entry as unknown as Record<string, unknown>,
      expiresAt,
    });

    await this.undoEntryRepo.save(row);
  }

  /**
   * Delete all expired undo_stack_entries (called by UndoStackScheduler).
   * Returns the number of rows deleted.
   */
  async deleteExpiredEntries(): Promise<number> {
    const result = await this.undoEntryRepo.delete({
      expiresAt: LessThan(new Date()),
    });
    return result.affected ?? 0;
  }

  /**
   * Scan Redis keys matching a pattern
   */
  private async scanKeys(pattern: string): Promise<string[]> {
    const keys: string[] = [];
    let cursor = '0';

    do {
      const [nextCursor, matchedKeys] = await this.redis.scan(
        cursor,
        'MATCH',
        pattern,
        'COUNT',
        100,
      );
      cursor = nextCursor;
      keys.push(...matchedKeys);
    } while (cursor !== '0');

    return keys;
  }
}
