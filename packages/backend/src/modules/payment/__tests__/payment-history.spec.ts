/**
 * Payment history helpers + scheduler tests (#1150)
 *
 * Suite A — payment.helpers.ts
 *   1. appendPaymentHistory — append-only semantics
 *   2. retryOnVersionConflict — concurrent retry simulation
 *   3. redactSensitiveFields — sensitive field sanitization
 *
 * Suite B — payment-history.scheduler.ts
 *   1. @Cron('0 3 * * *') metadata present
 *   2. compressAndArchive() calls compress_payment_history SQL function
 *   3. Returns 0 when no payments with history
 *   4. handleHistoryCleanup() swallows errors (process does not crash)
 */

import 'reflect-metadata';

const SCHEDULE_CRON_OPTIONS = 'SCHEDULE_CRON_OPTIONS';

import { appendPaymentHistory, retryOnVersionConflict } from '../payment.helpers';
import {
  PaymentHistoryScheduler,
  HISTORY_CAP_PER_PAYMENT,
  ARCHIVE_AGE_INTERVAL,
} from '../payment-history.scheduler';
import { Payment } from '../../../entities/payment.entity';
import { PaymentStatus, PaymentType, PaymentMethod } from '../../../entities/payment.entity';

// ─── Helpers ──────────────────────────────────────────────────────────────────

function makePayment(overrides: Partial<Payment> = {}): Payment {
  const p = new Payment();
  p.id = 'pay-001';
  p.userId = 'user-001';
  p.status = PaymentStatus.PENDING;
  p.type = PaymentType.CREDIT_PURCHASE;
  p.method = PaymentMethod.CARD;
  p.amount = 10000;
  p.refundedAmount = 0;
  p.metadata = {};
  p.version = 1;
  Object.assign(p, overrides);
  return p;
}

// ─── Suite A: appendPaymentHistory ────────────────────────────────────────────

describe('appendPaymentHistory — #1150', () => {
  describe('append-only semantics', () => {
    it('adds first entry when history is empty', () => {
      const p = makePayment();
      appendPaymentHistory(p, { event: 'initiated', to: PaymentStatus.PENDING });

      expect(p.metadata?.history).toHaveLength(1);
      expect(p.metadata?.history?.[0].event).toBe('initiated');
    });

    it('always appends at the end — never overwrites existing entries', () => {
      const p = makePayment();
      appendPaymentHistory(p, { event: 'initiated', to: PaymentStatus.PENDING });
      appendPaymentHistory(p, {
        event: 'verified',
        from: PaymentStatus.PENDING,
        to: PaymentStatus.COMPLETED,
      });
      appendPaymentHistory(p, {
        event: 'refunded',
        from: PaymentStatus.COMPLETED,
        to: PaymentStatus.REFUNDED,
      });

      const hist = p.metadata?.history ?? [];
      expect(hist).toHaveLength(3);
      expect(hist[0].event).toBe('initiated');
      expect(hist[1].event).toBe('verified');
      expect(hist[2].event).toBe('refunded');
    });

    it('does not mutate existing entries', () => {
      const p = makePayment();
      appendPaymentHistory(p, { event: 'initiated', to: PaymentStatus.PENDING });
      const firstEntry = p.metadata!.history![0];
      const firstAt = firstEntry.at;

      appendPaymentHistory(p, { event: 'verified', to: PaymentStatus.COMPLETED });

      // First entry unchanged
      expect(p.metadata!.history![0].at).toBe(firstAt);
      expect(p.metadata!.history![0].event).toBe('initiated');
    });

    it('works when metadata is undefined', () => {
      const p = makePayment({ metadata: undefined as any });
      appendPaymentHistory(p, { event: 'initiated', to: PaymentStatus.PENDING });

      expect(p.metadata?.history).toHaveLength(1);
    });

    it('preserves existing metadata fields alongside history', () => {
      const p = makePayment({ metadata: { orderId: 'ord-123' } as any });
      appendPaymentHistory(p, { event: 'initiated' });

      expect((p.metadata as any).orderId).toBe('ord-123');
      expect(p.metadata?.history).toHaveLength(1);
    });

    it('auto-sets `at` timestamp when not provided', () => {
      const before = new Date().toISOString();
      const p = makePayment();
      appendPaymentHistory(p, { event: 'initiated' });
      const after = new Date().toISOString();

      const at = p.metadata!.history![0].at;
      expect(at >= before).toBe(true);
      expect(at <= after).toBe(true);
    });

    it('respects a provided `at` value', () => {
      const fixedAt = '2026-01-01T00:00:00.000Z';
      const p = makePayment();
      appendPaymentHistory(p, { event: 'initiated', at: fixedAt });

      expect(p.metadata!.history![0].at).toBe(fixedAt);
    });

    it('stores from/to/idempotencyKey fields when provided', () => {
      const p = makePayment();
      appendPaymentHistory(p, {
        event: 'status_changed',
        from: PaymentStatus.PENDING,
        to: PaymentStatus.COMPLETED,
        idempotencyKey: 'idem-key-001',
      });

      const entry = p.metadata!.history![0];
      expect(entry.from).toBe(PaymentStatus.PENDING);
      expect(entry.to).toBe(PaymentStatus.COMPLETED);
      expect(entry.idempotencyKey).toBe('idem-key-001');
    });
  });

  describe('sensitive field redaction', () => {
    it('redacts billingKey in payload', () => {
      const p = makePayment();
      appendPaymentHistory(p, {
        event: 'webhook_received',
        payload: { billingKey: 'bk-secret-123', amount: 5000 },
      });

      const entry = p.metadata!.history![0];
      expect(entry.payload?.billingKey).toBe('[REDACTED]');
      expect(entry.payload?.amount).toBe(5000);
    });

    it('redacts cardNumber, accountNumber, secret, password, token', () => {
      const p = makePayment();
      appendPaymentHistory(p, {
        event: 'webhook_received',
        payload: {
          cardNumber: '1234-5678',
          accountNumber: '999',
          secret: 'shhh',
          password: 'pw123',
          token: 'tok-abc',
          orderId: 'ord-1',
        },
      });

      const pl = p.metadata!.history![0].payload!;
      expect(pl.cardNumber).toBe('[REDACTED]');
      expect(pl.accountNumber).toBe('[REDACTED]');
      expect(pl.secret).toBe('[REDACTED]');
      expect(pl.password).toBe('[REDACTED]');
      expect(pl.token).toBe('[REDACTED]');
      expect(pl.orderId).toBe('ord-1'); // safe — not redacted
    });

    it('redacts nested sensitive fields', () => {
      const p = makePayment();
      appendPaymentHistory(p, {
        event: 'webhook_received',
        payload: {
          outer: {
            billingKey: 'nested-secret',
            visible: 'ok',
          },
        },
      });

      const nested = p.metadata!.history![0].payload!.outer as Record<string, unknown>;
      expect(nested.billingKey).toBe('[REDACTED]');
      expect(nested.visible).toBe('ok');
    });

    it('omits payload field entirely when no payload provided', () => {
      const p = makePayment();
      appendPaymentHistory(p, { event: 'initiated' });

      const entry = p.metadata!.history![0];
      expect('payload' in entry).toBe(false);
    });
  });
});

// ─── Suite A2: retryOnVersionConflict ─────────────────────────────────────────

describe('retryOnVersionConflict — #1150', () => {
  function makeVersionError(): Error {
    const err = new Error('Optimistic lock conflict');
    err.name = 'OptimisticLockVersionMismatchError';
    return err;
  }

  it('returns result immediately when fn succeeds on first try', async () => {
    const fn = jest.fn().mockResolvedValue('ok');
    const result = await retryOnVersionConflict(fn);
    expect(result).toBe('ok');
    expect(fn).toHaveBeenCalledTimes(1);
  });

  it('retries up to 3 times on OptimisticLockVersionMismatchError then succeeds', async () => {
    let attempt = 0;
    const fn = jest.fn().mockImplementation(async () => {
      attempt++;
      if (attempt < 3) throw makeVersionError();
      return 'success-on-3';
    });

    const result = await retryOnVersionConflict(fn);
    expect(result).toBe('success-on-3');
    expect(fn).toHaveBeenCalledTimes(3);
  });

  it('re-throws after MAX_RETRIES (3) consecutive version conflicts', async () => {
    const fn = jest.fn().mockRejectedValue(makeVersionError());

    await expect(retryOnVersionConflict(fn)).rejects.toMatchObject({
      name: 'OptimisticLockVersionMismatchError',
    });
    expect(fn).toHaveBeenCalledTimes(4); // attempt 0,1,2,3 = 4 calls
  });

  it('does NOT retry on non-version errors', async () => {
    const otherError = new Error('DB connection lost');
    const fn = jest.fn().mockRejectedValue(otherError);

    await expect(retryOnVersionConflict(fn)).rejects.toThrow('DB connection lost');
    expect(fn).toHaveBeenCalledTimes(1);
  });

  it('concurrent simulation — two callers competing on version conflict', async () => {
    // Simulates two concurrent calls: first caller always wins, second always conflicts.
    // Caller B should eventually get 'winner' after retries.
    let callCount = 0;
    const fn = jest.fn().mockImplementation(async () => {
      callCount++;
      if (callCount === 1) return 'caller-A-wins';
      if (callCount <= 3) throw makeVersionError(); // B conflicts twice
      return 'caller-B-retried';
    });

    const [resA, resB] = await Promise.all([
      retryOnVersionConflict(() => fn()),
      retryOnVersionConflict(() => fn()),
    ]);

    // A got it immediately, B retried and eventually succeeded
    expect(resA).toBe('caller-A-wins');
    expect(resB).toBe('caller-B-retried');
  });
});

// ─── Suite B: PaymentHistoryScheduler ────────────────────────────────────────

function makeDataSource(paymentsWithHistory = 2, archivedCount = 5) {
  const queryMock = jest.fn().mockImplementation(async (sql: string) => {
    if (sql.includes('COUNT(*)')) {
      return [{ cnt: String(paymentsWithHistory) }];
    }
    if (sql.includes('compress_payment_history')) {
      return [{ compress_payment_history: String(archivedCount) }];
    }
    return [];
  });
  return { query: queryMock };
}

function makeScheduler(ds: ReturnType<typeof makeDataSource>) {
  return new PaymentHistoryScheduler(ds as any);
}

describe('PaymentHistoryScheduler — #1150', () => {
  // ── 1. @Cron metadata ───────────────────────────────────────────────────────

  describe('@Cron("0 3 * * *") decorator metadata', () => {
    it('handleHistoryCleanup has @Cron schedule metadata', () => {
      const metadata = Reflect.getMetadata(
        SCHEDULE_CRON_OPTIONS,
        PaymentHistoryScheduler.prototype.handleHistoryCleanup,
      );
      expect(metadata).toBeDefined();
    });

    it('cron expression is "0 3 * * *" (nightly 03:00 UTC)', () => {
      const metadata = Reflect.getMetadata(
        SCHEDULE_CRON_OPTIONS,
        PaymentHistoryScheduler.prototype.handleHistoryCleanup,
      );
      const cronExpr = typeof metadata === 'string' ? metadata : metadata?.cronTime;
      expect(cronExpr).toBe('0 3 * * *');
    });
  });

  // ── 2. compressAndArchive calls SQL function ────────────────────────────────

  describe('compressAndArchive()', () => {
    it('calls compress_payment_history SQL function', async () => {
      const ds = makeDataSource(3, 7);
      const scheduler = makeScheduler(ds);

      const archived = await scheduler.compressAndArchive();

      const calls: string[] = (ds.query as jest.Mock).mock.calls.map(c => c[0] as string);
      expect(calls.some(s => s.includes('compress_payment_history'))).toBe(true);
      expect(archived).toBe(7);
    });

    it('passes HISTORY_CAP_PER_PAYMENT and ARCHIVE_AGE_INTERVAL to SQL', async () => {
      const ds = makeDataSource(1, 3);
      const scheduler = makeScheduler(ds);

      await scheduler.compressAndArchive();

      const compressCall = (ds.query as jest.Mock).mock.calls.find(c =>
        (c[0] as string).includes('compress_payment_history'),
      );
      expect(compressCall).toBeDefined();
      expect(compressCall[1]).toEqual([HISTORY_CAP_PER_PAYMENT, ARCHIVE_AGE_INTERVAL]);
    });

    it('HISTORY_CAP_PER_PAYMENT constant is 50', () => {
      expect(HISTORY_CAP_PER_PAYMENT).toBe(50);
    });

    it('ARCHIVE_AGE_INTERVAL constant is "90 days"', () => {
      expect(ARCHIVE_AGE_INTERVAL).toBe('90 days');
    });

    it('returns 0 and skips compress call when no payments have history', async () => {
      const ds = makeDataSource(0, 99);
      const scheduler = makeScheduler(ds);

      const archived = await scheduler.compressAndArchive();

      expect(archived).toBe(0);
      const calls: string[] = (ds.query as jest.Mock).mock.calls.map(c => c[0] as string);
      expect(calls.some(s => s.includes('compress_payment_history'))).toBe(false);
    });
  });

  // ── 3. handleHistoryCleanup swallows errors ────────────────────────────────

  describe('error resilience', () => {
    it('does NOT throw when DataSource.query rejects', async () => {
      const ds = { query: jest.fn().mockRejectedValue(new Error('connection lost')) };
      const scheduler = makeScheduler(ds as any);

      await expect(scheduler.handleHistoryCleanup()).resolves.not.toThrow();
    });

    it('does NOT throw when compress_payment_history returns unexpected value', async () => {
      const ds = {
        query: jest.fn().mockImplementation(async (sql: string) => {
          if (sql.includes('COUNT(*)')) return [{ cnt: '5' }];
          if (sql.includes('compress_payment_history')) return [{ compress_payment_history: null }];
          return [];
        }),
      };
      const scheduler = makeScheduler(ds as any);

      await expect(scheduler.handleHistoryCleanup()).resolves.not.toThrow();
    });
  });
});
