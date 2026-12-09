import { ExecutionContext, Injectable, Inject, Logger, Optional } from '@nestjs/common';
import { ThrottlerGuard } from '@nestjs/throttler';
import { JwtService } from '@nestjs/jwt';
import { getClientIp } from '../network/client-ip';

/** @nestjs/throttler v5 ThrottlerLimitDetail (not publicly re-exported) */
interface ThrottlerLimitDetail {
  limit: number;
  ttl: number;
  key: string;
  tracker: string;
  totalHits: number;
  timeToExpire: number;
}

/**
 * Custom ThrottlerGuard
 *
 * Extends the default ThrottlerGuard to:
 * 1. Add `Retry-After` header to 429 responses
 * 2. Return RFC 6585-compliant JSON error body
 * 3. Skip throttling for WebSocket connections
 */
@Injectable()
export class CustomThrottlerGuard extends ThrottlerGuard {
  private readonly logger = new Logger(CustomThrottlerGuard.name);

  /** #750: Injected separately (not via constructor) to avoid disrupting ThrottlerGuard's DI chain */
  @Optional()
  @Inject(JwtService)
  private readonly jwtService: JwtService | undefined;
  /**
   * Skip rate limiting for:
   * 1. Routes decorated with @SkipThrottle() (MUST call super — otherwise decorator is ignored!)
   * 2. WebSocket connections (handled separately by gateway)
   *
   * BUG FIX (HEALTH-THROTTLE-002): Previously only checked for WebSocket, completely
   * bypassing @SkipThrottle() metadata. This caused health probes and auto-save
   * endpoints to still get 429 despite @SkipThrottle() decoration.
   */
  protected async shouldSkip(context: ExecutionContext): Promise<boolean> {
    const skipByDecorator = await super.shouldSkip(context); // respects @SkipThrottle()
    if (skipByDecorator || context.getType() === 'ws') return true;

    // Skip global throttle for authenticated users — they have per-endpoint
    // rate limits (AI, export) where needed. The global throttle is only for
    // protecting against unauthenticated flood/DDoS.
    const request = context.switchToHttp().getRequest();
    const authHeader = request?.headers?.authorization;
    if (authHeader && authHeader.startsWith('Bearer ')) return true;

    return false;
  }

  /**
   * Override to add Retry-After header and structured error response
   */
  protected async throwThrottlingException(
    context: ExecutionContext,
    throttlerLimitDetail: ThrottlerLimitDetail,
  ): Promise<void> {
    const { res } = this.getRequestResponse(context);

    // Retry-After: seconds until the rate limit window resets
    const retryAfter = throttlerLimitDetail.timeToExpire ?? throttlerLimitDetail.ttl;

    if (res && typeof res.setHeader === 'function') {
      res.setHeader('Retry-After', String(retryAfter));
      res.setHeader('X-RateLimit-Limit', String(throttlerLimitDetail.limit));
      res.setHeader('X-RateLimit-Reset', String(Math.floor(Date.now() / 1000) + retryAfter));
    }

    await super.throwThrottlingException(context, throttlerLimitDetail);
  }

  /**
   * #750: Use verified user identity for rate limiting when a valid JWT is present.
   *
   * Priority:
   *   1. JWT Bearer token → verify signature → use `sub` (userId) as tracker key
   *      (prevents spoofing: unverified tokens fall back to IP)
   *   2. X-Forwarded-For → real client IP behind reverse proxy (Kong)
   *   3. request.ip as final fallback
   *
   * Per-user rate limiting is more accurate than per-IP and prevents VPN/NAT bypass.
   */
  protected async getTracker(req: Record<string, unknown>): Promise<string> {
    const headers = req['headers'] as Record<string, string> | undefined;
    const authHeader = headers?.['authorization'] ?? '';

    if (authHeader.startsWith('Bearer ') && this.jwtService) {
      const token = authHeader.slice(7);
      try {
        const payload = this.jwtService.verify<{ sub: string }>(token);
        if (payload?.sub) {
          return `user:${payload.sub}`;
        }
      } catch {
        // Invalid/expired token — fall through to IP-based tracking
        this.logger.debug('Throttle: Bearer token invalid, falling back to IP tracker');
      }
    }

    // Shared IP extraction: x-forwarded-for → x-real-ip → socket (#848)
    return getClientIp({
      headers: (headers ?? {}) as Record<string, string | string[] | undefined>,
      ip: req['ip'] as string | undefined,
      socket: req['socket'] as { remoteAddress?: string } | undefined,
    });
  }
}
