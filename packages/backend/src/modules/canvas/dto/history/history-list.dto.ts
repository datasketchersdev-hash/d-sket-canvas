/**
 * History List DTOs
 *
 * Response DTOs for canvas history list endpoints.
 *
 * BE-VERSIONING-001 fix: Response shape aligned with FE HistoryList/HistoryEntry types.
 * FE expects: { entries, total, page, limit, totalPages, hasMore }
 * FE HistoryEntry expects: { timestamp (number), canvasVersion, ... }
 */

import { z } from 'zod';
import { createZodDto } from 'nestjs-zod';
import { Expose, Type } from 'class-transformer';
import { PaginationMetaDto } from '../canvas-list.dto';

// ─── Schemas ─────────────────────────────────────────────────────────────────

export const HistoryEntrySchema = z.object({
  id: z.string(),
  type: z.string(),
  version: z.number(),
  canvasVersion: z.number(),
  timestamp: z.number(),
  userId: z.string(),
  userName: z.string(),
  description: z.string(),
  createdAt: z.string(),
  isCompressed: z.boolean(),
  operationCount: z.number(),
});

// ─── Response DTOs ────────────────────────────────────────────────────────────

/**
 * Single history entry DTO — aligned with FE HistoryEntry type
 */
export class HistoryEntryDto {
  @Expose() id: string;
  @Expose() type: string;
  @Expose() version: number;
  @Expose() canvasVersion: number; // FE expects canvasVersion (BE-VERSIONING-001)
  @Expose() timestamp: number; // FE expects number ms, not ISO string (BE-VERSIONING-001)
  @Expose() userId: string;
  @Expose() userName: string;
  @Expose() description: string;
  @Expose() createdAt: string;
  @Expose() isCompressed: boolean;
  @Expose() operationCount: number;
}

/**
 * Paginated history list response DTO — aligned with FE HistoryList type
 *
 * FE HistoryList expects: { entries, total, page, limit, totalPages, hasMore }
 */
export class HistoryListDto {
  @Expose()
  @Type(() => HistoryEntryDto)
  entries: HistoryEntryDto[]; // FE expects 'entries', not 'items' (BE-VERSIONING-001)

  @Expose() total: number;
  @Expose() page: number;
  @Expose() limit: number;
  @Expose() totalPages: number;
  @Expose() hasMore: boolean; // FE expects 'hasMore' at root level (BE-VERSIONING-001)

  @Expose()
  @Type(() => PaginationMetaDto)
  meta: PaginationMetaDto;

  /**
   * Create a HistoryListDto from raw data
   */
  static create(
    items: HistoryEntryDto[],
    total: number,
    page: number,
    limit: number,
  ): HistoryListDto {
    const totalPages = Math.ceil(total / limit);
    const hasMore = page < totalPages;

    const result = new HistoryListDto();
    result.entries = items; // FE expects 'entries'
    result.total = total;
    result.page = page;
    result.limit = limit;
    result.totalPages = totalPages;
    result.hasMore = hasMore; // FE expects 'hasMore' at root
    result.meta = {
      page,
      limit,
      total,
      totalPages,
      hasNextPage: hasMore,
      hasPrevPage: page > 1,
    };

    return result;
  }
}
