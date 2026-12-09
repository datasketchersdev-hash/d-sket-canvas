import { z } from 'zod';
import { createZodDto } from 'nestjs-zod';

/**
 * Allowed sort columns for cursor pagination.
 * ORDER BY uses direct string interpolation, so only whitelisted column names are permitted.
 */
export const CURSOR_PAGINATION_ALLOWED_SORT_COLUMNS = [
  'id',
  'createdAt',
  'updatedAt',
  'name',
] as const;
export type CursorPaginationSortColumn = (typeof CURSOR_PAGINATION_ALLOWED_SORT_COLUMNS)[number];

/**
 * Sort direction
 */
export enum SortDirection {
  ASC = 'asc',
  DESC = 'desc',
}

// ─── Schemas ─────────────────────────────────────────────────────────────────

export const CursorPaginationQuerySchema = z.object({
  cursor: z.string().optional(),
  limit: z.coerce.number().int().min(1).max(100).default(20),
  sortDirection: z.nativeEnum(SortDirection).default(SortDirection.DESC),
  sortBy: z
    .enum(CURSOR_PAGINATION_ALLOWED_SORT_COLUMNS, {
      message: `sortBy must be one of: ${CURSOR_PAGINATION_ALLOWED_SORT_COLUMNS.join(', ')}`,
    })
    .default('createdAt'),
});

export const KeysetPaginationQuerySchema = z.object({
  afterId: z.string().optional(),
  beforeId: z.string().optional(),
  afterTimestamp: z.string().optional(),
  beforeTimestamp: z.string().optional(),
  limit: z.coerce.number().int().min(1).max(100).default(20),
  sortDirection: z.nativeEnum(SortDirection).default(SortDirection.DESC),
});

// ─── Input DTOs ───────────────────────────────────────────────────────────────

export class CursorPaginationQueryDto extends createZodDto(CursorPaginationQuerySchema) {}
export class KeysetPaginationQueryDto extends createZodDto(KeysetPaginationQuerySchema) {}

// ─── Response / helper classes (no validation) ───────────────────────────────

export class CursorPageInfo {
  hasNextPage: boolean;
  hasPreviousPage: boolean;
  startCursor?: string;
  endCursor?: string;
}

export class CursorPaginatedResponse<T> {
  items: T[];
  pageInfo: CursorPageInfo;
  estimatedTotal?: number;
}

export interface CursorData {
  id: string;
  sortValue?: string | number | Date;
  sortField?: string;
}

export function encodeCursor(data: CursorData): string {
  const json = JSON.stringify(data);
  return Buffer.from(json).toString('base64url');
}

export function decodeCursor(cursor: string): CursorData | null {
  try {
    const json = Buffer.from(cursor, 'base64url').toString('utf-8');
    return JSON.parse(json) as CursorData;
  } catch {
    return null;
  }
}
