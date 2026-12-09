/**
 * Undo/Redo Result DTOs
 *
 * Response DTOs for undo and redo operations.
 */

import { z } from 'zod';
import { createZodDto } from 'nestjs-zod';
import { Expose, Type } from 'class-transformer';
import { HistoryEntryDto, HistoryEntrySchema } from './history-list.dto';

// ─── Schemas ─────────────────────────────────────────────────────────────────

export const UndoResultSchema = z.object({
  success: z.boolean(),
  operation: HistoryEntrySchema.nullable(),
  newVersion: z.number(),
  canUndo: z.boolean(),
  canRedo: z.boolean(),
  error: z.string().optional(),
});

export const RedoResultSchema = z.object({
  success: z.boolean(),
  operation: HistoryEntrySchema.nullable(),
  newVersion: z.number(),
  canUndo: z.boolean(),
  canRedo: z.boolean(),
  error: z.string().optional(),
});

// ─── Response DTOs ────────────────────────────────────────────────────────────

/**
 * Result of an undo operation
 */
export class UndoResultDto {
  @Expose() success: boolean;
  @Expose() @Type(() => HistoryEntryDto) operation: HistoryEntryDto | null;
  @Expose() newVersion: number;
  @Expose() canUndo: boolean;
  @Expose() canRedo: boolean;
  @Expose() error?: string | undefined;
}

/**
 * Result of a redo operation
 */
export class RedoResultDto {
  @Expose() success: boolean;
  @Expose() @Type(() => HistoryEntryDto) operation: HistoryEntryDto | null;
  @Expose() newVersion: number;
  @Expose() canUndo: boolean;
  @Expose() canRedo: boolean;
  @Expose() error?: string | undefined;
}
