/**
 * Restore Result DTO
 *
 * Response DTO for canvas restore operation.
 */

import { z } from 'zod';
import { createZodDto } from 'nestjs-zod';
import { Expose, Type } from 'class-transformer';

// ─── Schemas ─────────────────────────────────────────────────────────────────

export const RestoreChangesSchema = z.object({
  nodesAdded: z.number(),
  nodesRemoved: z.number(),
  nodesModified: z.number(),
  edgesAdded: z.number(),
  edgesRemoved: z.number(),
});

export const RestoreResultSchema = z.object({
  success: z.boolean(),
  newVersion: z.number(),
  version: z.number(),
  restoredFromVersion: z.number(),
  changes: RestoreChangesSchema,
  restoredAt: z.string(),
});

// ─── Response DTOs ────────────────────────────────────────────────────────────

/**
 * Change summary for restore operation
 */
export class RestoreChangesDto {
  @Expose() nodesAdded: number;
  @Expose() nodesRemoved: number;
  @Expose() nodesModified: number;
  @Expose() edgesAdded: number;
  @Expose() edgesRemoved: number;
}

/**
 * Result of restoring canvas to a specific version
 *
 * BE-VERSIONING-001 fix: Added `version` alias for `newVersion`.
 * FE RestoreResult expects: { success, version, ... }
 */
export class RestoreResultDto {
  @Expose() success: boolean;
  @Expose() newVersion: number;
  @Expose() version: number; // FE RestoreResult.version (BE-VERSIONING-001)
  @Expose() restoredFromVersion: number;
  @Expose() @Type(() => RestoreChangesDto) changes: RestoreChangesDto;
  @Expose() restoredAt: string;
}
