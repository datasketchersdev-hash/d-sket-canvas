/**
 * UndoStackEntry — DB-backed persistence for 24h+ undo (#1168)
 *
 * The UndoStackService uses Redis lists (TTL = 24h) as the primary undo/redo
 * store.  When Redis expires the keys, undo history is lost.
 *
 * This entity provides a durable fallback:
 *   - Written on every pushUndo / pushRedo (dual-write alongside Redis)
 *   - Queried when the Redis list is empty (popUndo DB fallback)
 *   - Cleaned up nightly at 04:00 UTC after 60 days (UndoStackScheduler)
 *
 * Design:
 *   - No FK constraints — canvas/user may be soft-deleted while history
 *     rows must still be queryable for audit purposes.
 *   - Full UndoOperationEntry stored as JSONB so the DB is self-contained
 *     (no join to canvas_operations needed at restore time).
 *   - Rows are immutable once written; stack state is tracked by selecting
 *     the row with the MAX createdAt per (canvasId, userId, stackType).
 */

import { Entity, PrimaryGeneratedColumn, Column, CreateDateColumn, Index } from 'typeorm';

export type UndoStackEntryType = 'undo' | 'redo';

@Entity('undo_stack_entries')
@Index(['canvasId', 'userId', 'stackType'])
@Index(['expiresAt'])
export class UndoStackEntry {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  /** Canvas this entry belongs to */
  @Column({ type: 'uuid' })
  canvasId: string;

  /** User who performed the operation */
  @Column({ type: 'uuid' })
  userId: string;

  /**
   * Stack the entry currently lives in.
   * 'undo' — waiting to be undone
   * 'redo' — waiting to be redone (moved here after a popUndo)
   */
  @Column({ type: 'varchar', length: 4 })
  stackType: UndoStackEntryType;

  /**
   * Full UndoOperationEntry (operation + inverseOperation + versions + timestamp).
   * Self-contained — no FK to canvas_operations required.
   */
  @Column({ type: 'jsonb' })
  entryData: Record<string, unknown>;

  /**
   * Hard expiry date — row can be deleted by the cleanup cron after this date.
   * Set to 60 days after creation.
   */
  @Column({ type: 'timestamp with time zone' })
  expiresAt: Date;

  @CreateDateColumn({ type: 'timestamp with time zone' })
  createdAt: Date;
}
