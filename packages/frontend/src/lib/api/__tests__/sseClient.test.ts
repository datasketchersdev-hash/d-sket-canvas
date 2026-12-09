/**
 * sseClient unit tests (#1108)
 *
 * Covers:
 * - appendQueryParam helper
 * - connectSSE: normal stream, HTTP error, network error, parse error (non-fatal),
 *   close() mid-stream (AbortError silenced), onClose callback
 */

import { describe, it, expect, vi, beforeEach } from 'vitest';
import { connectSSE, appendQueryParam } from '../sseClient';

// ── helpers ───────────────────────────────────────────────────────────────────

/** Build a ReadableStream that emits chunks and then closes */
function makeStream(chunks: string[]): ReadableStream<Uint8Array> {
  const encoder = new TextEncoder();
  return new ReadableStream({
    start(controller) {
      for (const chunk of chunks) {
        controller.enqueue(encoder.encode(chunk));
      }
      controller.close();
    },
  });
}

function makeResponse(body: ReadableStream<Uint8Array> | null, status = 200) {
  return {
    ok: status >= 200 && status < 300,
    status,
    body,
  } as unknown as Response;
}

// ── appendQueryParam ──────────────────────────────────────────────────────────

describe('appendQueryParam', () => {
  it('adds ? when no existing query string', () => {
    expect(appendQueryParam('http://x.com/path', 'a', '1')).toBe('http://x.com/path?a=1');
  });

  it('adds & when query string already exists', () => {
    expect(appendQueryParam('http://x.com/path?b=2', 'a', '1')).toBe('http://x.com/path?b=2&a=1');
  });

  it('percent-encodes key and value', () => {
    expect(appendQueryParam('http://x.com/', 'k e y', 'v al')).toBe('http://x.com/?k%20e%20y=v%20al');
  });
});

// ── connectSSE ────────────────────────────────────────────────────────────────

describe('connectSSE', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it('delivers parsed messages and calls onClose on normal stream end', async () => {
    const body = makeStream(['data: {"n":1}\n\ndata: {"n":2}\n\n']);
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(makeResponse(body)));

    const received: unknown[] = [];
    let closed = false;

    await new Promise<void>((resolve) => {
      connectSSE({
        url: 'http://test/stream',
        onMessage: (d) => received.push(d),
        onClose: () => { closed = true; resolve(); },
      });
    });

    expect(received).toEqual([{ n: 1 }, { n: 2 }]);
    expect(closed).toBe(true);
  });

  it('appends lastSeq as query param', async () => {
    const body = makeStream([]);
    const mockFetch = vi.fn().mockResolvedValue(makeResponse(body));
    vi.stubGlobal('fetch', mockFetch);

    await new Promise<void>((resolve) => {
      connectSSE({ url: 'http://test/stream', onMessage: () => {}, onClose: resolve, lastSeq: 7 });
    });

    const calledUrl = mockFetch.mock.calls[0][0] as string;
    expect(calledUrl).toContain('lastSeq=7');
  });

  it('calls onError with kind=http on non-ok response', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(makeResponse(null, 403)));

    const error = await new Promise<{ kind: string; status?: number }>((resolve) => {
      connectSSE({ url: 'http://test/stream', onMessage: () => {}, onError: resolve });
    });

    expect(error.kind).toBe('http');
    expect(error.status).toBe(403);
  });

  it('calls onError with kind=network on fetch rejection', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('Failed to fetch')));

    const error = await new Promise<{ kind: string }>((resolve) => {
      connectSSE({ url: 'http://test/stream', onMessage: () => {}, onError: resolve });
    });

    expect(error.kind).toBe('network');
  });

  it('skips messages where parse() throws (non-fatal, stream continues)', async () => {
    const body = makeStream(['data: {"n":1}\n\ndata: {"n":2}\n\ndata: {"n":3}\n\n']);
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(makeResponse(body)));

    const received: unknown[] = [];

    await new Promise<void>((resolve) => {
      connectSSE({
        url: 'http://test/stream',
        parse: (raw) => {
          const r = raw as { n: number };
          if (r.n === 2) throw new Error('bad message');
          return raw;
        },
        onMessage: (d) => received.push(d),
        onClose: resolve,
      });
    });

    // n=2 skipped, n=1 and n=3 delivered
    expect(received).toEqual([{ n: 1 }, { n: 3 }]);
  });

  it('silences AbortError when close() is called', async () => {
    // Stream that never closes by itself
    let externalController: ReadableStreamDefaultController<Uint8Array>;
    const body = new ReadableStream<Uint8Array>({
      start(c) { externalController = c; },
    });
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(makeResponse(body)));

    const onError = vi.fn();
    const onClose = vi.fn();

    const stream = connectSSE({ url: 'http://test/stream', onMessage: () => {}, onError, onClose });

    // Close immediately — should not trigger onError
    stream.close();

    // Give the async loop a tick to process the abort
    await new Promise((r) => setTimeout(r, 20));

    // Close the external controller to avoid unhandled errors in the test
    externalController!.close();

    expect(onError).not.toHaveBeenCalled();
  });

  it('uses parse() result as the onMessage argument', async () => {
    const body = makeStream(['data: {"x":42}\n\n']);
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(makeResponse(body)));

    const received: unknown[] = [];

    await new Promise<void>((resolve) => {
      connectSSE({
        url: 'http://test/stream',
        parse: (raw) => ({ transformed: (raw as { x: number }).x * 2 }),
        onMessage: (d) => received.push(d),
        onClose: resolve,
      });
    });

    expect(received).toEqual([{ transformed: 84 }]);
  });

  it('sends Authorization header when provided', async () => {
    const body = makeStream([]);
    const mockFetch = vi.fn().mockResolvedValue(makeResponse(body));
    vi.stubGlobal('fetch', mockFetch);

    await new Promise<void>((resolve) => {
      connectSSE({
        url: 'http://test/stream',
        headers: { Authorization: 'Bearer tok123' },
        onMessage: () => {},
        onClose: resolve,
      });
    });

    const fetchHeaders = mockFetch.mock.calls[0][1].headers as Record<string, string>;
    expect(fetchHeaders['Authorization']).toBe('Bearer tok123');
    expect(fetchHeaders['Accept']).toBe('text/event-stream');
  });
});
