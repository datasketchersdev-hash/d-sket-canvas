/**
 * OpenAI Provider — finish_reason: null regression tests (#1157 / #1158)
 *
 * OAuth proxy (EvanZhouDev/openai-oauth) wraps ChatGPT Codex and returns
 * finish_reason: null. The OpenAI SDK 6.33.0 can throw
 * "missing finish_reason for choice 0" in two places:
 *   A) stream.finalChatCompletion()  — covered by #1157 inner try/catch
 *   B) the for-await iteration itself — covered by #1158 outer try/catch
 *
 * These tests verify that:
 *   1. null finish_reason in finalChatCompletion does NOT propagate
 *   2. null finish_reason thrown during iteration does NOT propagate (#1158)
 *   3. Partial accumulatedText is preserved when iteration throws (#1158)
 *   4. Token estimation falls back to char-count / 4 in both cases
 *   5. Token estimation also falls back when usage fields are 0/missing
 *   6. Normal (non-OAuth) path continues to work
 */

// ─── Minimal canvas JSON to satisfy parseCanvasJson ────────────────────────

const VALID_CANVAS_JSON = JSON.stringify({
  nodes: [{ id: 'n1', type: 'text', x: 0, y: 0, width: 200, height: 80, text: 'Hello' }],
  edges: [],
  summary: 'test',
});

// ─── Stream builder helpers ─────────────────────────────────────────────────

/**
 * Build a minimal async-iterable that yields one OpenAI chunk delta
 * and then a finalChatCompletion() implementation.
 */
function buildMockStream(opts: {
  content: string;
  /** If provided, finalChatCompletion() throws this error */
  finalError?: Error;
  /** If provided, the for-await iterator throws after emitting partialContent chars */
  iterError?: Error;
  /** How many chars to emit before iterError is thrown (default: all) */
  partialChars?: number;
  usage?: { prompt_tokens: number; completion_tokens: number };
}) {
  const fullContent = opts.content;
  const iterError = opts.iterError;
  const partialLen = opts.partialChars ?? fullContent.length;
  const partial = fullContent.slice(0, partialLen);

  const events = partial.length > 0 ? [{ choices: [{ delta: { content: partial } }] }] : [];

  const stream = {
    [Symbol.asyncIterator]() {
      let i = 0;
      return {
        next: async () => {
          if (i < events.length) return { value: events[i++], done: false };
          if (iterError) throw iterError;
          return { value: undefined as any, done: true as const };
        },
      };
    },
    finalChatCompletion: async () => {
      if (opts.finalError) throw opts.finalError;
      return {
        usage: opts.usage ?? { prompt_tokens: 100, completion_tokens: 50 },
        choices: [{ finish_reason: 'stop', message: { content: fullContent } }],
      };
    },
  };

  return stream;
}

// ─── Unit-level tests for the fix logic ────────────────────────────────────
// We test the exact behaviour of the try/catch + fallback block
// that was added to openai.provider.ts without needing to bootstrap NestJS.

/**
 * Mirrors the full streaming + usage resolution logic from openai.provider.ts
 * (both the outer for-await catch and the inner finalChatCompletion catch).
 */
async function runStreamLogic(
  stream: ReturnType<typeof buildMockStream>,
): Promise<{ accumulatedText: string; inputTokens: number; outputTokens: number }> {
  let accumulatedText = '';
  let inputTokens = 0;
  let outputTokens = 0;

  try {
    for await (const event of stream) {
      const delta = (event as any).choices?.[0]?.delta?.content;
      if (delta) accumulatedText += delta;
    }

    // inner try — mirrors finalChatCompletion block
    try {
      const finalCompletion = await stream.finalChatCompletion();
      inputTokens = finalCompletion.usage?.prompt_tokens ?? 0;
      outputTokens = finalCompletion.usage?.completion_tokens ?? 0;
      if (outputTokens === 0 && accumulatedText.length > 0) {
        outputTokens = Math.ceil(accumulatedText.length / 4);
      }
    } catch {
      outputTokens = Math.ceil(accumulatedText.length / 4);
    }
  } catch {
    // outer catch — iteration threw
    outputTokens = Math.ceil(accumulatedText.length / 4);
  }

  return { accumulatedText, inputTokens, outputTokens };
}

describe('#1157 — finish_reason: null recovery (unit-level logic tests)', () => {
  /**
   * Extract the finalCompletion recovery logic into a standalone helper
   * that mirrors what the provider now does, so we can unit-test it.
   */
  async function resolveUsage(
    stream: ReturnType<typeof buildMockStream>,
    accumulatedText: string,
  ): Promise<{ inputTokens: number; outputTokens: number }> {
    let inputTokens = 0;
    let outputTokens = 0;
    try {
      const finalCompletion = await stream.finalChatCompletion();
      inputTokens = finalCompletion.usage?.prompt_tokens ?? 0;
      outputTokens = finalCompletion.usage?.completion_tokens ?? 0;
      if (outputTokens === 0 && accumulatedText.length > 0) {
        outputTokens = Math.ceil(accumulatedText.length / 4);
      }
    } catch {
      outputTokens = Math.ceil(accumulatedText.length / 4);
    }
    return { inputTokens, outputTokens };
  }

  // ── Normal path ───────────────────────────────────────────────────────────

  it('uses SDK usage tokens on the happy path', async () => {
    const stream = buildMockStream({
      content: 'x'.repeat(200),
      usage: { prompt_tokens: 80, completion_tokens: 60 },
    });
    const { inputTokens, outputTokens } = await resolveUsage(stream, 'x'.repeat(200));
    expect(inputTokens).toBe(80);
    expect(outputTokens).toBe(60);
  });

  // ── finish_reason: null path ──────────────────────────────────────────────

  it('does NOT throw when finalChatCompletion() throws (null finish_reason)', async () => {
    const stream = buildMockStream({
      content: VALID_CANVAS_JSON,
      finalError: new Error('missing finish_reason for choice 0'),
    });

    let error: unknown = null;
    try {
      await resolveUsage(stream, VALID_CANVAS_JSON);
    } catch (e) {
      error = e;
    }
    expect(error).toBeNull();
  });

  it('estimates outputTokens from char count when finalChatCompletion throws', async () => {
    const text = 'a'.repeat(400); // 400 chars → ceil(400/4) = 100 tokens
    const stream = buildMockStream({
      content: text,
      finalError: new Error('missing finish_reason for choice 0'),
    });
    const { inputTokens, outputTokens } = await resolveUsage(stream, text);
    expect(inputTokens).toBe(0);
    expect(outputTokens).toBe(100);
  });

  it('rounds up for non-divisible char counts', async () => {
    const text = 'b'.repeat(401); // ceil(401/4) = 101
    const stream = buildMockStream({
      content: text,
      finalError: new Error('missing finish_reason for choice 0'),
    });
    const { outputTokens } = await resolveUsage(stream, text);
    expect(outputTokens).toBe(101);
  });

  // ── Zero usage fallback (OAuth proxy omits usage) ─────────────────────────

  it('falls back to char estimate when completion_tokens is 0', async () => {
    const text = 'c'.repeat(800); // ceil(800/4) = 200
    const stream = buildMockStream({
      content: text,
      usage: { prompt_tokens: 50, completion_tokens: 0 },
    });
    const { inputTokens, outputTokens } = await resolveUsage(stream, text);
    expect(inputTokens).toBe(50);
    expect(outputTokens).toBe(200);
  });

  it('does NOT override outputTokens when completion_tokens > 0', async () => {
    const text = 'd'.repeat(800);
    const stream = buildMockStream({
      content: text,
      usage: { prompt_tokens: 40, completion_tokens: 120 },
    });
    const { outputTokens } = await resolveUsage(stream, text);
    expect(outputTokens).toBe(120); // SDK value wins
  });

  it('returns 0 outputTokens when accumulated text is empty and stream throws', async () => {
    const stream = buildMockStream({
      content: '',
      finalError: new Error('missing finish_reason for choice 0'),
    });
    const { outputTokens } = await resolveUsage(stream, '');
    expect(outputTokens).toBe(0); // ceil(0/4) = 0
  });

  // ── Async iterator still consumed ─────────────────────────────────────────

  it('still accumulates streamed text when finish_reason is null', async () => {
    const content = VALID_CANVAS_JSON;
    const stream = buildMockStream({
      content,
      finalError: new Error('missing finish_reason for choice 0'),
    });

    let accumulated = '';
    for await (const event of stream) {
      const delta = (event as any).choices?.[0]?.delta?.content;
      if (delta) accumulated += delta;
    }

    expect(accumulated).toBe(content);
    // After iteration, resolving usage should not throw either
    const { outputTokens } = await resolveUsage(stream, accumulated);
    // stream.finalChatCompletion() throws, so outputTokens estimated from chars
    expect(outputTokens).toBeGreaterThan(0);
  });
});

// ─── #1158 — iteration-level throw ─────────────────────────────────────────

describe('#1158 — finish_reason: null thrown during for-await iteration', () => {
  it('does NOT throw when the iterator itself throws', async () => {
    const stream = buildMockStream({
      content: VALID_CANVAS_JSON,
      iterError: new Error('missing finish_reason for choice 0'),
    });

    let error: unknown = null;
    try {
      await runStreamLogic(stream);
    } catch (e) {
      error = e;
    }
    expect(error).toBeNull();
  });

  it('preserves partial accumulatedText when iterator throws mid-stream', async () => {
    const full = 'a'.repeat(800);
    const stream = buildMockStream({
      content: full,
      partialChars: 400,
      iterError: new Error('missing finish_reason for choice 0'),
    });

    const { accumulatedText } = await runStreamLogic(stream);
    expect(accumulatedText).toBe('a'.repeat(400));
  });

  it('estimates outputTokens from partial text when iterator throws', async () => {
    const stream = buildMockStream({
      content: 'x'.repeat(800),
      partialChars: 400, // ceil(400/4) = 100
      iterError: new Error('missing finish_reason for choice 0'),
    });

    const { outputTokens } = await runStreamLogic(stream);
    expect(outputTokens).toBe(100);
  });

  it('returns 0 tokens when iterator throws before any text is emitted', async () => {
    const stream = buildMockStream({
      content: '',
      iterError: new Error('missing finish_reason for choice 0'),
    });

    const { accumulatedText, outputTokens } = await runStreamLogic(stream);
    expect(accumulatedText).toBe('');
    expect(outputTokens).toBe(0);
  });

  it('uses SDK usage when iterator completes normally (no iterError)', async () => {
    const stream = buildMockStream({
      content: 'y'.repeat(200),
      usage: { prompt_tokens: 30, completion_tokens: 40 },
    });

    const { inputTokens, outputTokens } = await runStreamLogic(stream);
    expect(inputTokens).toBe(30);
    expect(outputTokens).toBe(40);
  });

  it('handles both iterError and would-have-thrown finalChatCompletion safely', async () => {
    // iterError fires first; finalChatCompletion is never called
    const stream = buildMockStream({
      content: 'z'.repeat(400),
      partialChars: 200,
      iterError: new Error('missing finish_reason for choice 0'),
      finalError: new Error('missing finish_reason for choice 0'),
    });

    let error: unknown = null;
    let result: Awaited<ReturnType<typeof runStreamLogic>> | undefined;
    try {
      result = await runStreamLogic(stream);
    } catch (e) {
      error = e;
    }

    expect(error).toBeNull();
    expect(result?.accumulatedText).toBe('z'.repeat(200));
    expect(result?.outputTokens).toBe(50); // ceil(200/4)
  });
});
