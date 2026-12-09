/**
 * ProxyFallbackProvider + OpenAIProxyCircuitBreakerService Unit Tests (#1130)
 *
 * Covers:
 *   - Normal path: primary succeeds → success recorded, no fallback
 *   - Proxy error → fallback used, failure count incremented
 *   - Failure threshold reached → circuit OPENS
 *   - Circuit OPEN → fallback used immediately without calling primary
 *   - Circuit HALF_OPEN (after 5min) → primary probed again
 *   - Non-proxy error → propagated as-is (not caught as proxy error)
 *   - isProxyError detection for various error signatures
 *   - checkHealth reflects circuit state
 */

import { ConfigService } from '@nestjs/config';
import { OpenAIProxyCircuitBreakerService } from '../services/openai-proxy-circuit-breaker.service';
import { ProxyFallbackProvider } from '../providers/proxy-fallback.provider';
import {
  LLMProvider,
  GenerateChunk,
  GenerateChunkType,
  GenerateOptions,
  DiagramType,
} from '../providers/llm-provider.interface';

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function makeConfig(overrides: Record<string, string> = {}): ConfigService {
  return {
    get: jest.fn((key: string, defaultVal?): unknown => overrides[key] ?? defaultVal),
  } as unknown as ConfigService;
}

function makeCircuitBreaker(threshold = 3): OpenAIProxyCircuitBreakerService {
  const cb = new OpenAIProxyCircuitBreakerService(
    makeConfig({ OPENAI_PROXY_FAILURE_THRESHOLD: String(threshold) }),
  );
  return cb;
}

/** Async generator that yields one COMPLETE chunk then returns */
async function* happyGenerator(): AsyncGenerator<GenerateChunk> {
  yield {
    type: GenerateChunkType.COMPLETE,
    data: {
      type: 'complete',
      summary: 'ok',
      totalNodes: 1,
      totalEdges: 0,
      tokensUsed: { inputTokens: 10, outputTokens: 10, totalTokens: 20 },
    },
    timestamp: new Date(),
  };
}

/** Provider that always succeeds */
function makeSuccessProvider(name = 'primary'): jest.Mocked<LLMProvider> {
  return {
    name,
    displayName: name,
    isAvailable: true,
    generateCanvas: jest.fn().mockImplementation(() => happyGenerator()),
    estimateCredits: jest.fn().mockReturnValue({ credits: 5, breakdown: {}, isApproximate: true }),
    checkHealth: jest.fn().mockResolvedValue({ isHealthy: true, lastChecked: new Date() }),
  } as unknown as jest.Mocked<LLMProvider>;
}

/** Provider that throws the given error on generateCanvas */
function makeFailingProvider(err: Error, name = 'primary'): jest.Mocked<LLMProvider> {
  const provider = makeSuccessProvider(name);
  provider.generateCanvas = jest.fn().mockImplementation(async function* () {
    throw err;
  });
  return provider;
}

/** Provider that yields a retryable parse error chunk */
function makeParseErrorProvider(name = 'primary'): jest.Mocked<LLMProvider> {
  const provider = makeSuccessProvider(name);
  provider.generateCanvas = jest.fn().mockImplementation(async function* () {
    yield {
      type: GenerateChunkType.ERROR,
      data: {
        type: 'error',
        code: 'PARSE_ERROR',
        message: 'Failed to parse canvas JSON from AI response',
        recoverable: true,
      },
      timestamp: new Date(),
    };
  });
  return provider;
}

const DEFAULT_OPTIONS: GenerateOptions = { diagramType: DiagramType.MINDMAP };

// ---------------------------------------------------------------------------
// Helpers to consume async generators
// ---------------------------------------------------------------------------
async function collect(gen: AsyncGenerator<GenerateChunk>): Promise<GenerateChunk[]> {
  const chunks: GenerateChunk[] = [];
  for await (const chunk of gen) {
    chunks.push(chunk);
  }
  return chunks;
}

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

describe('OpenAIProxyCircuitBreakerService', () => {
  describe('initial state', () => {
    it('should be CLOSED initially', () => {
      const cb = makeCircuitBreaker(3);
      expect(cb.getState()).toBe('CLOSED');
      expect(cb.isOpen()).toBe(false);
    });
  });

  describe('recordProxyFailure', () => {
    it('should open circuit after failure count reaches threshold', () => {
      const cb = makeCircuitBreaker(3);
      cb.recordProxyFailure();
      cb.recordProxyFailure();
      expect(cb.getState()).toBe('CLOSED');
      cb.recordProxyFailure(); // 3rd failure = threshold
      expect(cb.getState()).toBe('OPEN');
      expect(cb.isOpen()).toBe(true);
    });

    it('should not open before threshold', () => {
      const cb = makeCircuitBreaker(5);
      for (let i = 0; i < 4; i++) cb.recordProxyFailure();
      expect(cb.getState()).toBe('CLOSED');
    });
  });

  describe('recordSuccess', () => {
    it('should close an open circuit', () => {
      const cb = makeCircuitBreaker(1);
      cb.recordProxyFailure(); // opens
      expect(cb.getState()).toBe('OPEN');
      cb.recordSuccess();
      expect(cb.getState()).toBe('CLOSED');
      expect(cb.getFailureCount()).toBe(0);
    });
  });

  describe('HALF_OPEN state', () => {
    it('should transition to HALF_OPEN after 5 minutes', () => {
      const cb = makeCircuitBreaker(1);
      cb.recordProxyFailure(); // opens
      // Manually backdate openedAt by 5+ minutes
      (cb as unknown as { openedAt: number }).openedAt = Date.now() - 5 * 60 * 1_001;
      expect(cb.getState()).toBe('HALF_OPEN');
      expect(cb.isOpen()).toBe(false); // HALF_OPEN allows probe
    });
  });
});

describe('ProxyFallbackProvider', () => {
  describe('CLOSED circuit — primary succeeds', () => {
    it('should yield primary chunks and record success', async () => {
      const primary = makeSuccessProvider('primary');
      const fallback = makeSuccessProvider('fallback');
      const cb = makeCircuitBreaker(3);
      const provider = new ProxyFallbackProvider(primary, fallback, cb, 'claude');

      const chunks = await collect(provider.generateCanvas('prompt', DEFAULT_OPTIONS));

      expect(chunks).toHaveLength(1);
      expect(primary.generateCanvas).toHaveBeenCalledTimes(1);
      expect(fallback.generateCanvas).not.toHaveBeenCalled();
      expect(cb.getState()).toBe('CLOSED');
    });
  });

  describe('CLOSED circuit — primary throws ECONNREFUSED', () => {
    it('should fall back and increment failure count', async () => {
      const err = Object.assign(new Error('connect ECONNREFUSED'), { code: 'ECONNREFUSED' });
      const primary = makeFailingProvider(err);
      const fallback = makeSuccessProvider('fallback');
      const cb = makeCircuitBreaker(3);
      const provider = new ProxyFallbackProvider(primary, fallback, cb, 'claude');

      const chunks = await collect(provider.generateCanvas('prompt', DEFAULT_OPTIONS));

      expect(fallback.generateCanvas).toHaveBeenCalledTimes(1);
      expect(cb.getFailureCount()).toBe(1);
      expect(chunks).toHaveLength(1); // fallback completed
    });
  });

  describe('CLOSED circuit — primary yields retryable parse error', () => {
    it('should fall back and increment failure count', async () => {
      const primary = makeParseErrorProvider();
      const fallback = makeSuccessProvider('fallback');
      const cb = makeCircuitBreaker(3);
      const provider = new ProxyFallbackProvider(primary, fallback, cb, 'claude');

      const chunks = await collect(provider.generateCanvas('prompt', DEFAULT_OPTIONS));

      expect(fallback.generateCanvas).toHaveBeenCalledTimes(1);
      expect(cb.getFailureCount()).toBe(1);
      expect(chunks).toHaveLength(1);
      expect(chunks[0]?.type).toBe(GenerateChunkType.COMPLETE);
    });
  });

  describe('CLOSED circuit — failure threshold opens circuit', () => {
    it('should open circuit after threshold failures', async () => {
      const err = Object.assign(new Error('connect ECONNREFUSED'), { code: 'ECONNREFUSED' });
      const primary = makeFailingProvider(err);
      const fallback = makeSuccessProvider('fallback');
      const cb = makeCircuitBreaker(3);
      const provider = new ProxyFallbackProvider(primary, fallback, cb, 'claude');

      for (let i = 0; i < 3; i++) {
        await collect(provider.generateCanvas('prompt', DEFAULT_OPTIONS));
      }

      expect(cb.getState()).toBe('OPEN');
    });
  });

  describe('OPEN circuit', () => {
    it('should use fallback immediately without calling primary', async () => {
      const primary = makeSuccessProvider('primary');
      const fallback = makeSuccessProvider('fallback');
      const cb = makeCircuitBreaker(1);

      // Force circuit open
      cb.recordProxyFailure();
      expect(cb.isOpen()).toBe(true);

      const provider = new ProxyFallbackProvider(primary, fallback, cb, 'claude');
      await collect(provider.generateCanvas('prompt', DEFAULT_OPTIONS));

      expect(primary.generateCanvas).not.toHaveBeenCalled();
      expect(fallback.generateCanvas).toHaveBeenCalledTimes(1);
    });
  });

  describe('non-proxy error propagation', () => {
    it('should re-throw non-proxy errors without recording failure', async () => {
      const err = Object.assign(new Error('Unauthorized'), { status: 401 });
      const primary = makeFailingProvider(err);
      const fallback = makeSuccessProvider('fallback');
      const cb = makeCircuitBreaker(3);
      const provider = new ProxyFallbackProvider(primary, fallback, cb, 'claude');

      await expect(collect(provider.generateCanvas('prompt', DEFAULT_OPTIONS))).rejects.toThrow(
        'Unauthorized',
      );
      expect(fallback.generateCanvas).not.toHaveBeenCalled();
      expect(cb.getFailureCount()).toBe(0);
    });

    it('should re-throw 400 Bad Request without fallback', async () => {
      const err = Object.assign(new Error('Bad Request'), { status: 400 });
      const primary = makeFailingProvider(err);
      const fallback = makeSuccessProvider('fallback');
      const cb = makeCircuitBreaker(3);
      const provider = new ProxyFallbackProvider(primary, fallback, cb, 'claude');

      await expect(collect(provider.generateCanvas('prompt', DEFAULT_OPTIONS))).rejects.toThrow(
        'Bad Request',
      );
      expect(cb.getFailureCount()).toBe(0);
    });
  });

  describe('proxy error detection', () => {
    const makeProxy = () => {
      const primary = makeSuccessProvider();
      const fallback = makeSuccessProvider('fallback');
      const cb = makeCircuitBreaker(3);
      const provider = new ProxyFallbackProvider(primary, fallback, cb, 'claude');
      return { primary, fallback, cb, provider };
    };

    const proxyErrors: Array<[string, Error]> = [
      ['ECONNREFUSED', Object.assign(new Error('refused'), { code: 'ECONNREFUSED' })],
      ['ECONNRESET', Object.assign(new Error('reset'), { code: 'ECONNRESET' })],
      ['ETIMEDOUT', Object.assign(new Error('timed out'), { code: 'ETIMEDOUT' })],
      ['AbortError', Object.assign(new Error('aborted'), { name: 'AbortError' })],
      ['5xx APIError', Object.assign(new Error('internal'), { status: 503 })],
      ['timeout message', new Error('Request timeout after 30000ms')],
    ];

    for (const [label, err] of proxyErrors) {
      it(`should treat ${label} as proxy error and fall back`, async () => {
        const { provider, fallback, cb } = makeProxy();
        (provider['primary'] as jest.Mocked<LLMProvider>).generateCanvas = jest
          .fn()
          .mockImplementation(async function* () {
            throw err;
          });

        const chunks = await collect(provider.generateCanvas('prompt', DEFAULT_OPTIONS));

        expect(fallback.generateCanvas).toHaveBeenCalledTimes(1);
        expect(cb.getFailureCount()).toBe(1);
        expect(chunks).toHaveLength(1);
      });
    }
  });

  describe('checkHealth', () => {
    it('should report unhealthy when circuit is OPEN', async () => {
      const primary = makeSuccessProvider();
      const fallback = makeSuccessProvider('fallback');
      const cb = makeCircuitBreaker(1);
      cb.recordProxyFailure(); // open
      const provider = new ProxyFallbackProvider(primary, fallback, cb, 'claude');

      const health = await provider.checkHealth();
      expect(health.isHealthy).toBe(false);
      expect(health.errorMessage).toContain('OPEN');
    });

    it('should delegate to primary when circuit is CLOSED', async () => {
      const primary = makeSuccessProvider();
      primary.checkHealth = jest
        .fn()
        .mockResolvedValue({ isHealthy: true, lastChecked: new Date() });
      const fallback = makeSuccessProvider('fallback');
      const cb = makeCircuitBreaker(3);
      const provider = new ProxyFallbackProvider(primary, fallback, cb, 'claude');

      const health = await provider.checkHealth();
      expect(health.isHealthy).toBe(true);
      expect(primary.checkHealth).toHaveBeenCalled();
    });
  });
});
