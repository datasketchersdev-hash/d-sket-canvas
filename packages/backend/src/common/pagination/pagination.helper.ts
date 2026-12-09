import { SelectQueryBuilder, ObjectLiteral } from 'typeorm';
import { BadRequestException } from '@nestjs/common';
import {
  CursorPaginationQueryDto,
  KeysetPaginationQueryDto,
  CursorPageInfo,
  CursorPaginatedResponse,
  CursorData,
  SortDirection,
  CURSOR_PAGINATION_ALLOWED_SORT_COLUMNS,
  encodeCursor,
  decodeCursor,
} from './cursor-pagination.dto';

/**
 * Guard against SQL injection via ORDER BY column interpolation.
 * Called before any sortBy value is embedded into a raw query string.
 */
function assertSafeColumn(sortBy: string, allowed: readonly string[]): void {
  if (!allowed.includes(sortBy)) {
    throw new BadRequestException(
      `Invalid sortBy value: "${sortBy}". Allowed: ${allowed.join(', ')}`,
    );
  }
}

function buildCursorData(
  id: string,
  sortValue: string | number | Date | undefined,
  sortField: string,
): CursorData {
  return sortValue === undefined ? { id, sortField } : { id, sortValue, sortField };
}

/**
 * Offset pagination parameters
 */
export interface OffsetPaginationParams {
  page: number;
  limit: number;
  total: number;
}

/**
 * Cursor pagination parameters
 */
export interface CursorPaginationParams<T> {
  items: T[];
  limit: number;
  cursor?: CursorData | null;
  sortField: string;
  sortDirection: SortDirection;
}

/**
 * Pagination Helper
 *
 * Provides utilities for converting between pagination methods
 * and building efficient paginated queries.
 */
export class PaginationHelper {
  /**
   * Convert offset pagination to cursor pagination
   *
   * @param params - Offset pagination parameters
   * @returns Equivalent cursor pagination info
   */
  static offsetToCursor(params: OffsetPaginationParams): CursorPageInfo {
    const { page, limit, total } = params;
    const offset = (page - 1) * limit;

    return {
      hasNextPage: offset + limit < total,
      hasPreviousPage: page > 1,
      endCursor: encodeCursor({ id: `offset:${offset + limit}` }),
      ...(offset > 0 ? { startCursor: encodeCursor({ id: `offset:${offset}` }) } : {}),
    };
  }

  /**
   * Build cursor-paginated response
   *
   * @param params - Cursor pagination parameters
   * @returns Cursor paginated response
   */
  static buildCursorResponse<T extends { id: string; [key: string]: unknown }>(
    params: CursorPaginationParams<T>,
  ): CursorPaginatedResponse<T> {
    const { items, limit, sortField, sortDirection } = params;

    // Determine if there's a next/previous page
    // We fetch limit + 1 items to check if there's more
    const hasMore = items.length > limit;
    const displayItems = hasMore ? items.slice(0, limit) : items;
    const firstItem = displayItems[0];
    const lastItem = displayItems[displayItems.length - 1];

    // Build page info
    const pageInfo: CursorPageInfo = {
      hasNextPage: sortDirection === SortDirection.DESC ? hasMore : !!params.cursor,
      hasPreviousPage: sortDirection === SortDirection.DESC ? !!params.cursor : hasMore,
      ...(firstItem !== undefined
        ? {
            startCursor: encodeCursor(
              buildCursorData(
                firstItem.id,
                firstItem[sortField] as string | number | Date | undefined,
                sortField,
              ),
            ),
          }
        : {}),
      ...(lastItem !== undefined
        ? {
            endCursor: encodeCursor(
              buildCursorData(
                lastItem.id,
                lastItem[sortField] as string | number | Date | undefined,
                sortField,
              ),
            ),
          }
        : {}),
    };

    return {
      items: displayItems,
      pageInfo,
    };
  }

  /**
   * Apply cursor pagination to a TypeORM query builder
   *
   * @param qb - Query builder
   * @param query - Cursor pagination query DTO
   * @param alias - Entity alias in the query
   * @returns Modified query builder
   */
  static applyCursorPagination<T extends ObjectLiteral>(
    qb: SelectQueryBuilder<T>,
    query: CursorPaginationQueryDto,
    alias: string,
  ): SelectQueryBuilder<T> {
    const { cursor, limit = 20, sortBy = 'createdAt', sortDirection = SortDirection.DESC } = query;

    // Guard against ORDER BY injection — sortBy must be in the allowed whitelist.
    // DTO-level @IsIn() catches this for request-bound paths; this is a defence-in-depth
    // check for any programmatic callers that bypass DTO validation.
    assertSafeColumn(sortBy, CURSOR_PAGINATION_ALLOWED_SORT_COLUMNS);

    // Parse cursor if provided
    const cursorData = cursor ? decodeCursor(cursor) : null;

    // Apply cursor condition
    if (cursorData) {
      const operator = sortDirection === SortDirection.DESC ? '<' : '>';
      const sortValue = cursorData.sortValue;

      if (sortValue !== undefined) {
        qb.andWhere(
          `(${alias}.${sortBy} ${operator} :sortValue OR (${alias}.${sortBy} = :sortValue AND ${alias}.id ${operator} :cursorId))`,
          {
            sortValue,
            cursorId: cursorData.id,
          },
        );
      } else {
        qb.andWhere(`${alias}.id ${operator} :cursorId`, {
          cursorId: cursorData.id,
        });
      }
    }

    // Apply sorting
    const order = sortDirection === SortDirection.DESC ? 'DESC' : 'ASC';
    qb.orderBy(`${alias}.${sortBy}`, order);
    qb.addOrderBy(`${alias}.id`, order);

    // Fetch one extra to determine if there's more
    qb.take(limit + 1);

    return qb;
  }

  /**
   * Apply keyset pagination to a TypeORM query builder
   *
   * @param qb - Query builder
   * @param query - Keyset pagination query DTO
   * @param alias - Entity alias in the query
   * @returns Modified query builder
   */
  static applyKeysetPagination<T extends ObjectLiteral>(
    qb: SelectQueryBuilder<T>,
    query: KeysetPaginationQueryDto,
    alias: string,
  ): SelectQueryBuilder<T> {
    const {
      afterId,
      beforeId,
      afterTimestamp,
      beforeTimestamp,
      limit = 20,
      sortDirection = SortDirection.DESC,
    } = query;

    // Apply keyset conditions
    if (sortDirection === SortDirection.DESC) {
      if (afterTimestamp) {
        qb.andWhere(`${alias}.createdAt < :afterTimestamp`, {
          afterTimestamp: new Date(afterTimestamp),
        });
      }
      if (afterId) {
        qb.andWhere(`${alias}.id < :afterId`, { afterId });
      }
      if (beforeTimestamp) {
        qb.andWhere(`${alias}.createdAt > :beforeTimestamp`, {
          beforeTimestamp: new Date(beforeTimestamp),
        });
      }
      if (beforeId) {
        qb.andWhere(`${alias}.id > :beforeId`, { beforeId });
      }
    } else {
      if (afterTimestamp) {
        qb.andWhere(`${alias}.createdAt > :afterTimestamp`, {
          afterTimestamp: new Date(afterTimestamp),
        });
      }
      if (afterId) {
        qb.andWhere(`${alias}.id > :afterId`, { afterId });
      }
      if (beforeTimestamp) {
        qb.andWhere(`${alias}.createdAt < :beforeTimestamp`, {
          beforeTimestamp: new Date(beforeTimestamp),
        });
      }
      if (beforeId) {
        qb.andWhere(`${alias}.id < :beforeId`, { beforeId });
      }
    }

    // Apply sorting
    const order = sortDirection === SortDirection.DESC ? 'DESC' : 'ASC';
    qb.orderBy(`${alias}.createdAt`, order);
    qb.addOrderBy(`${alias}.id`, order);

    // Fetch one extra to determine if there's more
    qb.take(limit + 1);

    return qb;
  }

  /**
   * Estimate total count without COUNT(*)
   *
   * Uses table statistics for a fast estimate.
   * Falls back to COUNT(*) for small tables or if stats unavailable.
   *
   * @param qb - Query builder
   * @param threshold - Use exact count if estimated is below this threshold
   * @returns Estimated or exact total
   */
  static async estimateTotal<T extends ObjectLiteral>(
    qb: SelectQueryBuilder<T>,
    threshold: number = 10000,
  ): Promise<{ count: number; isEstimate: boolean }> {
    try {
      // Clone the query to get the count without affecting the original
      const countQb = qb.clone();

      // Get EXPLAIN output for statistics-based estimation
      // This works for PostgreSQL
      const rawQuery = countQb.getQuery();
      const result = await qb.connection.query(`EXPLAIN (FORMAT JSON) ${rawQuery}`);

      if (result && result[0] && result[0]['QUERY PLAN']) {
        const plan = result[0]['QUERY PLAN'][0];
        const estimate = plan?.Plan?.['Plan Rows'] || 0;

        // If estimate is below threshold, get exact count
        if (estimate < threshold) {
          const exactCount = await countQb.getCount();
          return { count: exactCount, isEstimate: false };
        }

        return { count: Math.round(estimate), isEstimate: true };
      }

      // Fallback to exact count
      const exactCount = await countQb.getCount();
      return { count: exactCount, isEstimate: false };
    } catch {
      // If estimation fails, get exact count
      const countQb = qb.clone();
      const exactCount = await countQb.getCount();
      return { count: exactCount, isEstimate: false };
    }
  }

  /**
   * Generate next cursor from the last item
   *
   * @param item - Last item in the current page
   * @param sortField - Field used for sorting
   * @returns Encoded cursor string
   */
  static generateNextCursor<T extends { id: string; [key: string]: unknown }>(
    item: T,
    sortField: string = 'createdAt',
  ): string {
    return encodeCursor({
      ...buildCursorData(item.id, item[sortField] as string | number | Date | undefined, sortField),
    });
  }

  /**
   * Generate previous cursor from the first item
   *
   * @param item - First item in the current page
   * @param sortField - Field used for sorting
   * @returns Encoded cursor string
   */
  static generatePrevCursor<T extends { id: string; [key: string]: unknown }>(
    item: T,
    sortField: string = 'createdAt',
  ): string {
    return encodeCursor({
      ...buildCursorData(item.id, item[sortField] as string | number | Date | undefined, sortField),
    });
  }

  /**
   * Build offset-pagination metadata
   *
   * @param total - Total number of items
   * @param page - Current page (1-based)
   * @param limit - Items per page
   * @returns Metadata object with pagination info
   */
  static buildOffsetMeta(
    total: number,
    page: number,
    limit: number,
  ): { total: number; page: number; limit: number; totalPages: number } {
    return {
      total,
      page,
      limit,
      totalPages: Math.ceil(total / limit),
    };
  }

  /**
   * Parse pagination parameters with defaults
   *
   * @param params - Raw pagination parameters
   * @returns Normalized pagination parameters
   */
  static normalizeParams(params: {
    page?: number | undefined;
    limit?: number | undefined;
    cursor?: string | undefined;
  }): {
    page: number;
    limit: number;
    offset: number;
    cursor?: CursorData | null;
  } {
    const page = Math.max(1, params.page || 1);
    const limit = Math.min(100, Math.max(1, params.limit || 20));
    const offset = (page - 1) * limit;
    const cursor = params.cursor ? decodeCursor(params.cursor) : null;

    return { page, limit, offset, cursor };
  }
}
