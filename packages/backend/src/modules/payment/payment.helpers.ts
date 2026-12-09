/**
 * Payment helper utilities (#1150)
 *
 * retryOnVersionConflict — wraps an async operation that may fail with
 *   OptimisticLockVersionMismatchError and retries up to MAX_RETRIES times
 *   with exponential back-off.  Used alongside @VersionColumn() to safely
 *   handle concurrent webhook deliveries without pessimistic locks alone.
 *
 * appendPaymentHistory — the ONLY safe way to add an entry to metadata.history[].
 *   Guarantees append-only semantics: never overwrites existing entries,
 *   always inserts at the end in chronological order.
 */

import { Logger } from '@nestjs/common';
import { Payment, PaymentHistoryEntry, PaymentMetadata } from '../../entities/payment.entity';

/** Maximum retry attempts on optimistic lock conflict */
export const MAX_VERSION_RETRIES = 3;

/** Base back-off delay in ms (doubles each retry: 50, 100, 200) */
const BASE_BACKOFF_MS = 50;

const versionLogger = new Logger('PaymentVersionRetry');

/**
 * Retry an async `fn` up to MAX_VERSION_RETRIES times when it throws
 * OptimisticLockVersionMismatchError (TypeORM @VersionColumn() conflict).
 *
 * Each retry waits BASE_BACKOFF_MS * 2^attempt ms before re-running.
 * On the final failure, the error is re-thrown.
 *
 * @example
 *   await retryOnVersionConflict(() =>
 *     dataSource.transaction(async manager => { ... manager.save(payment) ... })
 *   );
 */
export async function retryOnVersionConflict<T>(
  fn: () => Promise<T>,
  label = 'payment',
): Promise<T> {
  for (let attempt = 0; attempt <= MAX_VERSION_RETRIES; attempt++) {
    try {
      return await fn();
    } catch (err: unknown) {
      const isVersionConflict =
        err instanceof Error && err.name === 'OptimisticLockVersionMismatchError';

      if (!isVersionConflict || attempt === MAX_VERSION_RETRIES) {
        throw err;
      }

      const delay = BASE_BACKOFF_MS * Math.pow(2, attempt);
      versionLogger.warn(
        `[${label}] optimistic lock conflict (attempt ${attempt + 1}/${MAX_VERSION_RETRIES}) — retrying in ${delay}ms`,
      );
      await new Promise(resolve => setTimeout(resolve, delay));
    }
  }

  // Unreachable (for-loop re-throws on last attempt), but TypeScript needs it.
  throw new Error(`[${label}] retryOnVersionConflict: unreachable`);
}

/**
 * Append a new PaymentHistoryEntry to payment.metadata.history[].
 *
 * Rules:
 *   - Always appends at the end (chronological order guaranteed).
 *   - Never modifies existing entries.
 *   - Automatically sets `at` to the current ISO timestamp if omitted.
 *   - Redacts known sensitive fields from `payload` before storage.
 *
 * The caller is responsible for saving the payment entity after calling this.
 */
export function appendPaymentHistory(
  payment: Payment,
  entry: Omit<PaymentHistoryEntry, 'at'> & { at?: string },
): void {
  const metadata: PaymentMetadata = payment.metadata ?? {};
  const existing: PaymentHistoryEntry[] = metadata.history ?? [];

  const sanitisedPayload = entry.payload ? redactSensitiveFields(entry.payload) : undefined;

  const newEntry: PaymentHistoryEntry = {
    at: entry.at ?? new Date().toISOString(),
    event: entry.event,
    ...(entry.from !== undefined && { from: entry.from }),
    ...(entry.to !== undefined && { to: entry.to }),
    ...(entry.idempotencyKey !== undefined && { idempotencyKey: entry.idempotencyKey }),
    ...(sanitisedPayload !== undefined && { payload: sanitisedPayload }),
  };

  payment.metadata = {
    ...metadata,
    history: [...existing, newEntry],
  };
}

/** Fields that must never be stored in history payloads */
const SENSITIVE_FIELD_KEYS = new Set([
  'billingKey',
  'cardNumber',
  'accountNumber',
  'secret',
  'password',
  'token',
  'secretKey',
  'clientSecret',
]);

function redactSensitiveFields(payload: Record<string, unknown>): Record<string, unknown> {
  const result: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(payload)) {
    if (SENSITIVE_FIELD_KEYS.has(key)) {
      result[key] = '[REDACTED]';
    } else if (value !== null && typeof value === 'object' && !Array.isArray(value)) {
      result[key] = redactSensitiveFields(value as Record<string, unknown>);
    } else {
      result[key] = value;
    }
  }
  return result;
}
