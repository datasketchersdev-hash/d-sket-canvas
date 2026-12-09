/**
 * OpenAIProxyCircuitBreakerService (#1130)
 *
 * Singleton circuit breaker for the OpenAI OAuth proxy integration.
 * Tracks consecutive proxy failures (ECONNREFUSED / timeout / 5xx) and
 * opens the circuit when the failure count reaches the configured threshold,
 * preventing cascading failures during a proxy outage.
 *
 * States:
 *   CLOSED   — all requests go through the proxy (normal)
 *   OPEN     — proxy skipped; fallback provider used for all requests
 *   HALF_OPEN — after HALF_OPEN_MS (5 min), one probe is allowed through
 *               to test recovery; success → CLOSED, failure → OPEN again
 *
 * Environment variables:
 *   OPENAI_PROXY_FAILURE_THRESHOLD  — consecutive failures before OPEN (default 3)
 *   OPENAI_PROXY_FALLBACK_ENABLED   — master switch (default false)
 */

import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';

export type CircuitState = 'CLOSED' | 'OPEN' | 'HALF_OPEN';

@Injectable()
export class OpenAIProxyCircuitBreakerService {
  private readonly logger = new Logger(OpenAIProxyCircuitBreakerService.name);

  private failureCount = 0;
  private openedAt: number | null = null;

  private readonly threshold: number;
  /** 5 minutes before transitioning from OPEN → HALF_OPEN */
  private static readonly HALF_OPEN_MS = 5 * 60 * 1_000;

  constructor(private readonly configService: ConfigService) {
    this.threshold = parseInt(
      this.configService.get<string>('OPENAI_PROXY_FAILURE_THRESHOLD', '3'),
      10,
    );
  }

  /**
   * Current circuit state.
   * HALF_OPEN is returned when the circuit has been OPEN longer than HALF_OPEN_MS.
   */
  getState(): CircuitState {
    if (this.openedAt === null) return 'CLOSED';
    if (Date.now() - this.openedAt >= OpenAIProxyCircuitBreakerService.HALF_OPEN_MS) {
      return 'HALF_OPEN';
    }
    return 'OPEN';
  }

  /**
   * Returns true when requests should be routed to the fallback provider.
   * HALF_OPEN is treated as a probe opportunity — caller should attempt primary.
   */
  isOpen(): boolean {
    return this.getState() === 'OPEN';
  }

  /**
   * Record a proxy-layer failure (ECONNREFUSED / timeout / 5xx).
   * Opens the circuit when failureCount reaches the threshold.
   */
  recordProxyFailure(): void {
    this.failureCount++;
    if (this.failureCount >= this.threshold && this.openedAt === null) {
      this.openedAt = Date.now();
      this.logger.warn(
        `[circuit-breaker] OpenAI proxy circuit state=OPEN failures=${this.failureCount} threshold=${this.threshold} ` +
          `halfOpenInMin=${OpenAIProxyCircuitBreakerService.HALF_OPEN_MS / 60_000}`,
      );
    } else if (this.openedAt !== null) {
      // Re-open from HALF_OPEN state on probe failure
      this.openedAt = Date.now();
      this.logger.warn(
        `[circuit-breaker] OpenAI proxy probe failed — state=OPEN (re-opened) failures=${this.failureCount}`,
      );
    } else {
      this.logger.debug(
        `[circuit-breaker] OpenAI proxy failure ${this.failureCount}/${this.threshold}`,
      );
    }
  }

  /**
   * Record a successful proxy call.
   * Resets failure count and closes the circuit.
   */
  recordSuccess(): void {
    const wasOpen = this.openedAt !== null || this.failureCount > 0;
    this.failureCount = 0;
    this.openedAt = null;
    if (wasOpen) {
      this.logger.warn(
        `[circuit-breaker] OpenAI proxy circuit state=CLOSED — proxy responding normally`,
      );
    }
  }

  /** Exposed for health/monitoring endpoints. */
  getFailureCount(): number {
    return this.failureCount;
  }
}
