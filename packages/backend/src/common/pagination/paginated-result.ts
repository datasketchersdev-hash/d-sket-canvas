/**
 * Generic paginated result interface for offset-based pagination.
 * Use PaginationHelper.buildOffsetMeta() to build the metadata fields.
 */
export interface PaginatedResult<T> {
  items: T[];
  total: number;
  page: number;
  limit: number;
  totalPages: number;
}
