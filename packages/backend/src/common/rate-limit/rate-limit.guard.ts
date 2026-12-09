import {
  Injectable,
  CanActivate,
  ExecutionContext,
  HttpStatus,
  SetMetadata,
  Logger,
  CustomDecorator,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { Request, Response } from 'express';
import { RateLimitService, RateLimitResult } from './rate-limit.service';
import { BusinessException, ErrorCode } from '../errors';
import { getClientIp } from '../network/client-ip';

interface AuthenticatedRequest extends Request {
  user?: { id: string; email: string; isPremium?: boolean };
}

/**
 * Resolved request context returned by checkPrerequisites.
 * null means the request should bypass rate limiting.
 */
interface RateLimitContext {
  request: AuthenticatedRequest;
  response: Response;
  clientIp: string;
  user: AuthenticatedRequest['user'];
}

/**
 * Rate limit type constants
 */
export const RATE_LIMIT_KEY = 'rate_limit';
export const SKIP_RATE_LIMIT_KEY = 'skip_rate_limit';

/**
 * Rate limit metadata
 */
export interface RateLimitMetadata {
  /** Maximum points (requests) allowed */
  points: number;
  /** Duration of the window in seconds */
  duration: number;
  /** Custom key prefix */
  keyPrefix?: string;
  /** Use user ID instead of IP */
  useUserId?: boolean;
}

/**
 * @RateLimit Decorator
 *
 * Apply custom rate limit to a controller or route.
 *
 * @param points - Maximum requests allowed in the window
 * @param duration - Window duration in seconds
 *
 * @example
 * ```typescript
 * @RateLimit(10, 60) // 10 requests per minute
 * @Post('heavy-operation')
 * heavyOperation() { ... }
 * ```
 */
export const RateLimit = (
  points: number,
  duration: number,
  options?: Partial<RateLimitMetadata>,
): CustomDecorator<string> => SetMetadata(RATE_LIMIT_KEY, { points, duration, ...options });

/**
 * @SkipRateLimit Decorator
 *
 * Skip rate limiting for a specific route.
 *
 * @example
 * ```typescript
 * @SkipRateLimit()
 * @Get('health')
 * healthCheck() { ... }
 * ```
 */
export const SkipRateLimit = (): CustomDecorator<string> => SetMetadata(SKIP_RATE_LIMIT_KEY, true);

/**
 * Set rate limit headers on response
 */
function setRateLimitHeaders(response: Response, result: RateLimitResult): void {
  response.setHeader('X-RateLimit-Limit', result.limit);
  response.setHeader('X-RateLimit-Remaining', result.remaining);
  response.setHeader('X-RateLimit-Reset', Math.ceil(Date.now() / 1000) + result.resetIn);
}

/**
 * Rate Limit Guard
 *
 * Applies rate limiting based on @RateLimit decorator or default API limits.
 */
@Injectable()
export class RateLimitGuard implements CanActivate {
  protected readonly logger = new Logger(RateLimitGuard.name);

  constructor(
    protected readonly rateLimitService: RateLimitService,
    protected readonly reflector: Reflector,
  ) {}

  /**
   * Common pre-flight checks shared by all subclasses (#846):
   * 1. @SkipRateLimit decorator check
   * 2. IP whitelist check
   * 3. Premium user bypass check
   *
   * Returns null when the request should be allowed without rate limiting;
   * returns the resolved context object when rate limiting should proceed.
   */
  protected checkPrerequisites(context: ExecutionContext): RateLimitContext | null {
    const skipRateLimit = this.reflector.getAllAndOverride<boolean>(SKIP_RATE_LIMIT_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (skipRateLimit) return null;

    const request = context.switchToHttp().getRequest<AuthenticatedRequest>();
    const response = context.switchToHttp().getResponse<Response>();
    const clientIp = getClientIp(request);

    if (this.rateLimitService.isWhitelisted(clientIp)) return null;

    const user = request.user;
    if (user?.isPremium && this.rateLimitService.shouldBypassPremium()) return null;

    return { request, response, clientIp, user };
  }

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const ctx = this.checkPrerequisites(context);
    if (!ctx) return true;

    const { response, clientIp, user } = ctx;

    // Get rate limit metadata from decorator
    const metadata = this.reflector.getAllAndOverride<RateLimitMetadata>(RATE_LIMIT_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);

    // Build rate limit key
    const identifier = metadata?.useUserId && user?.id ? user.id : clientIp;
    const keyPrefix = metadata?.keyPrefix || 'api';
    const key = `${keyPrefix}:${identifier}`;

    // Get limits
    const points = metadata?.points ?? this.rateLimitService.getConfig().limits.api.points;
    const duration = metadata?.duration ?? this.rateLimitService.getConfig().limits.api.duration;

    // Check rate limit
    const result = await this.rateLimitService.consume({ key, points, duration });

    // Set rate limit headers
    setRateLimitHeaders(response, result);

    if (!result.allowed) {
      this.logger.warn(`Rate limit exceeded for ${identifier} (${points}/${duration}s)`);

      throw new BusinessException(
        ErrorCode.RATE_LIMIT_EXCEEDED,
        'Too many requests. Please try again later.',
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }

    return true;
  }
}

/**
 * AI Rate Limit Guard
 *
 * Specialized guard for AI generation endpoints with stricter limits.
 */
@Injectable()
export class AIRateLimitGuard extends RateLimitGuard {
  async canActivate(context: ExecutionContext): Promise<boolean> {
    const ctx = this.checkPrerequisites(context);
    if (!ctx) return true;

    const { response, clientIp, user } = ctx;
    const identifier = user?.id || clientIp;

    const result = await this.rateLimitService.checkAiLimit(identifier);
    setRateLimitHeaders(response, result);

    if (!result.allowed) {
      this.logger.warn(`AI rate limit exceeded for ${identifier}`);

      throw new BusinessException(
        ErrorCode.AI_RATE_LIMIT_EXCEEDED,
        'AI generation rate limit exceeded. Please wait before generating more content.',
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }

    return true;
  }
}

/**
 * Export Rate Limit Guard
 *
 * Specialized guard for export endpoints.
 */
@Injectable()
export class ExportRateLimitGuard extends RateLimitGuard {
  async canActivate(context: ExecutionContext): Promise<boolean> {
    const ctx = this.checkPrerequisites(context);
    if (!ctx) return true;

    const { response, clientIp, user } = ctx;
    const identifier = user?.id || clientIp;

    const result = await this.rateLimitService.checkExportLimit(identifier);
    setRateLimitHeaders(response, result);

    if (!result.allowed) {
      this.logger.warn(`Export rate limit exceeded for ${identifier}`);

      throw new BusinessException(
        ErrorCode.RATE_LIMIT_EXCEEDED,
        'Export rate limit exceeded. Please wait before exporting more files.',
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }

    return true;
  }
}
