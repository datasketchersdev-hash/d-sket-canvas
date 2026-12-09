/**
 * ProxyFallbackProvider (#1130)
 *
 * LLMProvider decorator that wraps a primary OpenAI+proxy provider with
 * automatic fallback to a secondary provider (Claude or direct OpenAI) using
 * a circuit breaker pattern.
 *
 * Circuit breaker states (managed by OpenAIProxyCircuitBreakerService):
 *   CLOSED   → try primary; record success/failure
 *   OPEN     → skip primary, delegate to fallback immediately
 *   HALF_OPEN → try primary as a probe; failure re-opens circuit
 *
 * Proxy errors detected:
 *   - ECONNREFUSED / ECONNRESET / ETIMEDOUT (network-layer)
 *   - AbortError (request timeout)
 *   - OpenAI SDK APIError with status >= 500
 *   - Error messages containing 'timeout' / 'timed out'
 *
 * Non-proxy errors (e.g. 400 Bad Request, auth failures) are propagated as-is.
 */

import { Logger } from '@nestjs/common';
import {
  LLMProvider,
  BaseLLMProvider,
  GenerateOptions,
  GenerateChunk,
  GenerateChunkType,
  CreditEstimate,
  ProviderHealth,
} from './llm-provider.interface';
import { OpenAIProxyCircuitBreakerService } from '../services/openai-proxy-circuit-breaker.service';

export class ProxyFallbackProvider extends BaseLLMProvider {
  private readonly logger = new Logger(ProxyFallbackProvider.name);

  readonly name = 'openai-proxy-fallback';
  readonly displayName: string;

  constructor(
    private readonly primary: LLMProvider,
    private readonly fallback: LLMProvider,
    private readonly circuitBreaker: OpenAIProxyCircuitBreakerService,
    /** Value of OPENAI_PROXY_FALLBACK_PROVIDER (for log messages) */
    private readonly fallbackProviderName: string,
  ) {
    super();
    this.displayName = `${primary.displayName} (proxy → ${fallback.displayName} fallback)`;
  }

  get isAvailable(): boolean {
    return this.primary.isAvailable || this.fallback.isAvailable;
  }

  async *generateCanvas(prompt: string, options: GenerateOptions): AsyncGenerator<GenerateChunk> {
    if (!this.circuitBreaker.isOpen()) {
      try {
        for await (const chunk of this.primary.generateCanvas(prompt, options)) {
          if (this.shouldFallbackFromChunk(chunk)) {
            this.circuitBreaker.recordProxyFailure();
            this.logger.warn(
              `[proxy-fallback] primary=${this.primary.name} chunk=${this.chunkSummary(chunk)} ` +
                `→ falling back to ${this.fallbackProviderName} circuitState=${this.circuitBreaker.getState()}`,
            );
            yield* this.fallback.generateCanvas(prompt, options);
            return;
          }

          yield chunk;
        }

        this.circuitBreaker.recordSuccess();
        return;
      } catch (err) {
        if (this.isProxyError(err)) {
          this.circuitBreaker.recordProxyFailure();
          this.logger.warn(
            `[proxy-fallback] primary=${this.primary.name} error=${this.errorSummary(err)} ` +
              `→ falling back to ${this.fallbackProviderName} circuitState=${this.circuitBreaker.getState()}`,
          );
          // Fall through to fallback below
        } else {
          // Non-proxy error (auth failure, bad request, etc.) — propagate as-is
          throw err;
        }
      }
    } else {
      this.logger.warn(
        `[proxy-fallback] circuit=OPEN — routing to ${this.fallbackProviderName} (primary skipped)`,
      );
    }

    yield* this.fallback.generateCanvas(prompt, options);
  }

  estimateCredits(prompt: string, options: GenerateOptions): CreditEstimate {
    // Use fallback estimate when circuit is open so the caller sees realistic costs
    return this.circuitBreaker.isOpen()
      ? this.fallback.estimateCredits(prompt, options)
      : this.primary.estimateCredits(prompt, options);
  }

  async checkHealth(): Promise<ProviderHealth> {
    const state = this.circuitBreaker.getState();
    if (state === 'OPEN') {
      return {
        isHealthy: false,
        errorMessage:
          `Proxy circuit OPEN (${this.circuitBreaker.getFailureCount()} failures) — ` +
          `using ${this.fallbackProviderName} fallback`,
        lastChecked: new Date(),
      };
    }
    return this.primary.checkHealth();
  }

  // -------------------------------------------------------------------------
  // Proxy error detection
  // -------------------------------------------------------------------------

  /**
   * Returns true if the error is attributable to the proxy layer
   * (network unreachable, connection refused, timeout, or 5xx upstream).
   * Auth failures (401/403) and client errors (400) are NOT proxy errors.
   */
  private isProxyError(err: unknown): boolean {
    if (!(err instanceof Error)) return false;

    // Node.js network errors
    const code = (err as NodeJS.ErrnoException).code;
    if (
      code === 'ECONNREFUSED' ||
      code === 'ECONNRESET' ||
      code === 'ETIMEDOUT' ||
      code === 'ENOTFOUND' ||
      code === 'EAI_AGAIN'
    ) {
      return true;
    }

    // Fetch / AbortController timeout
    if (err.name === 'AbortError') return true;

    // OpenAI SDK APIError: status >= 500 means upstream/proxy failure
    if ('status' in err && typeof (err as { status: unknown }).status === 'number') {
      const status = (err as { status: number }).status;
      if (status >= 500) return true;
    }

    // Generic timeout keywords in message
    const msg = err.message.toLowerCase();
    if (msg.includes('timeout') || msg.includes('timed out') || msg.includes('etimedout')) {
      return true;
    }

    return false;
  }

  private shouldFallbackFromChunk(chunk: GenerateChunk): boolean {
    if (chunk.type !== GenerateChunkType.ERROR || chunk.data.type !== 'error') {
      return false;
    }

    if (!chunk.data.recoverable) {
      return false;
    }

    if (chunk.data.code === 'PARSE_ERROR') {
      return true;
    }

    const msg = chunk.data.message.toLowerCase();
    return (
      msg.includes('cloudflare') ||
      msg.includes('access') ||
      msg.includes('html') ||
      msg.includes('invalid json') ||
      msg.includes('without sending any chunks')
    );
  }

  private chunkSummary(chunk: GenerateChunk): string {
    if (chunk.type !== GenerateChunkType.ERROR || chunk.data.type !== 'error') {
      return chunk.type;
    }

    return `${chunk.data.code}(recoverable=${chunk.data.recoverable})`;
  }

  private errorSummary(err: unknown): string {
    if (!(err instanceof Error)) return String(err);
    const code = (err as NodeJS.ErrnoException).code;
    return code ? `${err.name}(${code})` : err.name;
  }
}
