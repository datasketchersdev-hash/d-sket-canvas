/**
 * ETagInterceptor unit tests (#1156)
 *
 * Regression focus:
 *   - If-None-Match matches → 304 status set + downstream interceptors receive
 *     one emission (not EmptyError) because of(undefined) is used instead of EMPTY.
 *   - If-None-Match missing / no match → 200 + ETag header set.
 *   - Non-GET methods skip ETag processing.
 *   - disabled interceptor passes through.
 */

import { createHash } from 'node:crypto';
import { of, lastValueFrom } from 'rxjs';
import { toArray } from 'rxjs/operators';
import { ETagInterceptor } from './etag.interceptor';

// ─── Minimal mocks ─────────────────────────────────────────────────────────────

function makeContext(opts: {
  method?: string;
  url?: string;
  ifNoneMatch?: string;
  response?: Partial<{
    status: jest.Mock;
    setHeader: jest.Mock;
    end: jest.Mock;
    headersSent: boolean;
  }>;
}) {
  const req = {
    method: opts.method ?? 'GET',
    url: opts.url ?? '/test',
    headers: opts.ifNoneMatch ? { 'if-none-match': opts.ifNoneMatch } : {},
  };
  const res = {
    status: jest.fn().mockReturnThis(),
    setHeader: jest.fn(),
    end: jest.fn(),
    headersSent: false,
    ...opts.response,
  };
  return {
    switchToHttp: () => ({
      getRequest: () => req,
      getResponse: () => res,
    }),
    getHandler: () => ({}),
    getClass: () => ({}),
  } as any;
}

function makeHandler(data: unknown) {
  return { handle: () => of(data) };
}

// ─── Tests ────────────────────────────────────────────────────────────────────

describe('ETagInterceptor', () => {
  let interceptor: ETagInterceptor;

  beforeEach(() => {
    interceptor = new ETagInterceptor();
  });

  // ── #1156 regression: EMPTY → of(undefined) ────────────────────────────────

  describe('#1156 — 304 path emits one value, not zero (prevents EmptyError)', () => {
    it('observable completes with one emission when If-None-Match matches', async () => {
      // First request: get the real ETag
      const data = { hello: 'world' };
      const ctx1 = makeContext({});
      const obs1 = interceptor.intercept(ctx1 as any, makeHandler(data));
      const results1 = await lastValueFrom(obs1.pipe(toArray()));

      // The ETag header was set on ctx1's mock response
      const etag = (ctx1.switchToHttp().getResponse().setHeader as jest.Mock).mock.calls.find(
        ([key]) => key === 'ETag',
      )?.[1] as string;
      expect(etag).toBeTruthy();

      // Second request: send matching If-None-Match
      const ctx2 = makeContext({ ifNoneMatch: etag });
      const obs2 = interceptor.intercept(ctx2 as any, makeHandler(data));

      // Must NOT throw EmptyError — lastValueFrom on EMPTY would throw
      let emissions: unknown[] = [];
      let error: unknown = null;
      try {
        emissions = await lastValueFrom(obs2.pipe(toArray()));
      } catch (e) {
        error = e;
      }

      expect(error).toBeNull(); // no EmptyError
      expect(emissions).toHaveLength(1); // exactly one emission (undefined)
      expect(emissions[0]).toBeUndefined();
    });

    it('sets response.status(304) without ending the response early when ETag matches', async () => {
      const data = { foo: 'bar' };

      // First pass to compute ETag
      const ctx1 = makeContext({});
      await lastValueFrom(interceptor.intercept(ctx1 as any, makeHandler(data)));
      const etag = (ctx1.switchToHttp().getResponse().setHeader as jest.Mock).mock.calls.find(
        ([k]) => k === 'ETag',
      )?.[1] as string;

      // Second pass with matching ETag
      const ctx2 = makeContext({ ifNoneMatch: etag });
      const res2 = ctx2.switchToHttp().getResponse();
      await lastValueFrom(interceptor.intercept(ctx2 as any, makeHandler(data)));

      expect(res2.status).toHaveBeenCalledWith(304);
      expect(res2.end).not.toHaveBeenCalled();
    });

    it('downstream map operator receives the emission (no chain breakage)', async () => {
      const { map } = await import('rxjs/operators');
      const data = { x: 1 };

      // Get ETag
      const ctx1 = makeContext({});
      await lastValueFrom(interceptor.intercept(ctx1 as any, makeHandler(data)));
      const etag = (ctx1.switchToHttp().getResponse().setHeader as jest.Mock).mock.calls.find(
        ([k]) => k === 'ETag',
      )?.[1] as string;

      // Simulate a downstream interceptor that maps every emission
      const ctx2 = makeContext({ ifNoneMatch: etag });
      let downstreamCalled = false;

      const obs = interceptor.intercept(ctx2 as any, makeHandler(data)).pipe(
        map(v => {
          downstreamCalled = true;
          return v;
        }),
      );

      await lastValueFrom(obs.pipe(toArray()));
      // With EMPTY the map never fires; with of(undefined) it fires once
      expect(downstreamCalled).toBe(true);
    });
  });

  // ── Normal path (no match / no If-None-Match) ─────────────────────────────

  describe('normal path — no cache match', () => {
    it('sets ETag header when no If-None-Match sent', async () => {
      const ctx = makeContext({});
      const res = ctx.switchToHttp().getResponse();
      await lastValueFrom(interceptor.intercept(ctx as any, makeHandler({ a: 1 })));
      expect(res.setHeader).toHaveBeenCalledWith('ETag', expect.stringContaining('"'));
    });

    it('returns original data unchanged', async () => {
      const data = { value: 42 };
      const ctx = makeContext({});
      const result = await lastValueFrom(interceptor.intercept(ctx as any, makeHandler(data)));
      expect(result).toEqual(data);
    });

    it('serializes JSON once and reuses it for the size limit and ETag', async () => {
      const payload = { label: '\uD55C\uAE00' };
      const encoded = JSON.stringify(payload);
      const data = { toJSON: jest.fn(() => payload) };
      const bounded = new ETagInterceptor({ maxSize: encoded.length });
      const ctx = makeContext({});
      const res = ctx.switchToHttp().getResponse();

      expect(await lastValueFrom(bounded.intercept(ctx, makeHandler(data)))).toBe(data);
      expect(data.toJSON).toHaveBeenCalledTimes(1);
      expect(res.setHeader).toHaveBeenCalledWith(
        'ETag', `W/"${createHash('md5').update(encoded).digest('hex')}"`,
      );
    });

    it.each([
      ['string', '\uD55C\uAE00', 2],
      ['buffer', Buffer.from('\uD55C\uAE00'), 6],
    ] as const)('preserves the %s size threshold and hashes the original content', async (_name, data, size) => {
      const fits = new ETagInterceptor({ maxSize: size });
      const fitsContext = makeContext({});
      expect(await lastValueFrom(fits.intercept(fitsContext, makeHandler(data)))).toBe(data);
      expect(fitsContext.switchToHttp().getResponse().setHeader).toHaveBeenCalledWith(
        'ETag', `W/"${createHash('md5').update(data).digest('hex')}"`,
      );

      const oversized = new ETagInterceptor({ maxSize: size - 1 });
      const oversizedContext = makeContext({});
      expect(await lastValueFrom(oversized.intercept(oversizedContext, makeHandler(data)))).toBe(data);
      expect(oversizedContext.switchToHttp().getResponse().setHeader).not.toHaveBeenCalled();
    });

    it('does NOT return 304 when If-None-Match does not match', async () => {
      const ctx = makeContext({ ifNoneMatch: '"stale-etag-xyz"' });
      const res = ctx.switchToHttp().getResponse();
      await lastValueFrom(interceptor.intercept(ctx as any, makeHandler({ b: 2 })));
      expect(res.status).not.toHaveBeenCalledWith(304);
    });
  });

  // ── Non-GET requests skip ETag ─────────────────────────────────────────────

  describe('non-GET methods bypass ETag processing', () => {
    it.each(['POST', 'PUT', 'DELETE', 'PATCH'])('skips ETag for %s', async method => {
      const data = { ok: true };
      const ctx = makeContext({ method });
      const res = ctx.switchToHttp().getResponse();
      const result = await lastValueFrom(interceptor.intercept(ctx as any, makeHandler(data)));
      expect(result).toEqual(data);
      expect(res.setHeader).not.toHaveBeenCalled();
    });
  });

  // ── Disabled interceptor ───────────────────────────────────────────────────

  describe('disabled interceptor', () => {
    it('passes through data without any ETag processing', async () => {
      const disabled = new ETagInterceptor({ enabled: false });
      const data = { pass: true };
      const ctx = makeContext({});
      const res = ctx.switchToHttp().getResponse();
      const result = await lastValueFrom(disabled.intercept(ctx as any, makeHandler(data)));
      expect(result).toEqual(data);
      expect(res.setHeader).not.toHaveBeenCalled();
    });
  });

  // ── null/undefined data passthrough ───────────────────────────────────────

  describe('null/undefined data passthrough', () => {
    it('passes through null without setting ETag', async () => {
      const ctx = makeContext({});
      const res = ctx.switchToHttp().getResponse();
      const result = await lastValueFrom(interceptor.intercept(ctx as any, makeHandler(null)));
      expect(result).toBeNull();
      expect(res.setHeader).not.toHaveBeenCalled();
    });
  });
});
