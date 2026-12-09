import { QueryFailedError } from 'typeorm';

/**
 * PostgreSQL error codes used across services.
 * @see https://www.postgresql.org/docs/current/errcodes-appendix.html
 */
const PG_UNIQUE_VIOLATION = '23505';
const PG_FOREIGN_KEY_VIOLATION = '23503';
// 향후 사용 예약 (PG 에러 코드 reference) — 현재 미사용은 의도적 보존.
const _PG_NOT_NULL_VIOLATION = '23502';
const _PG_CHECK_VIOLATION = '23514';

/**
 * Returns true when the error is a PostgreSQL unique-constraint violation (23505).
 *
 * Handles both type-safe (`instanceof QueryFailedError`) and loose-cast
 * (`(error as { code? }).code`) patterns that exist across services, so all
 * callers can use a single consistent check.
 */
export function isDuplicateKeyError(error: unknown): boolean {
  if (error instanceof QueryFailedError) {
    return (error as QueryFailedError & { code?: string }).code === PG_UNIQUE_VIOLATION;
  }
  if (typeof error === 'object' && error !== null) {
    return (error as { code?: string }).code === PG_UNIQUE_VIOLATION;
  }
  return false;
}

/**
 * Returns true when the error is a PostgreSQL foreign-key violation (23503).
 */
export function isForeignKeyError(error: unknown): boolean {
  if (error instanceof QueryFailedError) {
    return (error as QueryFailedError & { code?: string }).code === PG_FOREIGN_KEY_VIOLATION;
  }
  if (typeof error === 'object' && error !== null) {
    return (error as { code?: string }).code === PG_FOREIGN_KEY_VIOLATION;
  }
  return false;
}
