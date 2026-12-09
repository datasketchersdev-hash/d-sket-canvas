import {
  Injectable,
  NestInterceptor,
  ExecutionContext,
  CallHandler,
  HttpStatus,
  Logger,
} from '@nestjs/common';
import { Observable, of } from 'rxjs';
import { switchMap } from 'rxjs/operators';
import { isSSERequest } from '../sse/sse-request.util';
import { safeRequestPath } from '../utils/safe-request-path';
import { Request, Response } from 'express';
import { createHash } from 'crypto';

/**
 * ETag Configuration
 */
export interface ETagConfig {
  /** Enable ETag generation (default: true) */
  enabled: boolean;
  /** Weak ETags (W/"...") vs Strong ETags (default: true for weak) */
  weak: boolean;
  /** Hash algorithm to use (default: 'md5') */
  algorithm: 'md5' | 'sha1' | 'sha256';
  /** Skip ETag for responses larger than this byte size (default: 1MB, 0 = no limit) */
  maxSize: number;
}

/**
 * HTTP methods that support ETag/If-None-Match
 */
const CACHEABLE_METHODS = ['GET', 'HEAD'];

/**
 * Content types that should have ETags generated
 * Note: Currently checking content-type header instead of whitelist
 */
// const ETAGGABLE_CONTENT_TYPES = [
//   'application/json',
//   'text/html',
//   'text/plain',
//   'text/xml',
//   'application/xml',
// ];

/**
 * Generate ETag from the same representation used for the size check.
 *
 * @param content - Response string, buffer, or serialized JSON
 * @param weak - Whether to generate weak ETag
 * @param algorithm - Hash algorithm
 * @returns ETag string
 */
function generateETag(content: string | Buffer, weak: boolean, algorithm: string): string {
  const digest = createHash(algorithm).update(content).digest('hex');

  return weak ? `W/"${digest}"` : `"${digest}"`;
}

/**
 * Check if ETag matches If-None-Match header
 *
 * @param etag - Generated ETag
 * @param ifNoneMatch - If-None-Match header value
 * @returns true if ETags match
 */
function etagMatches(etag: string, ifNoneMatch: string): boolean {
  if (!ifNoneMatch) {
    return false;
  }

  // Handle multiple ETags in If-None-Match (comma-separated)
  const tags = ifNoneMatch.split(',').map(tag => tag.trim());

  // Handle wildcard
  if (tags.includes('*')) {
    return true;
  }

  // Check if our ETag matches any of the provided tags
  // Handle weak comparison (W/"..." should match "...")
  const normalizedEtag = etag.replace(/^W\//, '');

  return tags.some(tag => {
    const normalizedTag = tag.replace(/^W\//, '');
    return normalizedTag === normalizedEtag || tag === etag;
  });
}

/**
 * ETag Interceptor
 *
 * Generates ETag headers for responses and handles conditional requests
 * with If-None-Match header, returning 304 Not Modified when appropriate.
 *
 * Benefits:
 * - Reduces bandwidth for unchanged resources
 * - Improves client-side caching
 * - Reduces server load for repeated requests
 *
 * @example
 * ```typescript
 * // Apply globally
 * app.useGlobalInterceptors(new ETagInterceptor());
 *
 * // Or per controller/route
 * @UseInterceptors(ETagInterceptor)
 * @Get('resource')
 * getResource() { ... }
 * ```
 */
@Injectable()
export class ETagInterceptor implements NestInterceptor {
  private readonly logger = new Logger(ETagInterceptor.name);
  private readonly enabled: boolean;
  private readonly weak: boolean;
  private readonly algorithm: string;
  private readonly maxSize: number;

  constructor(config?: Partial<ETagConfig>) {
    this.enabled = config?.enabled ?? true;
    this.weak = config?.weak ?? true;
    this.algorithm = config?.algorithm ?? 'md5';
    this.maxSize = config?.maxSize ?? 1024 * 1024; // 1MB default
  }

  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    if (!this.enabled) {
      return next.handle();
    }

    const httpContext = context.switchToHttp();
    const request = httpContext.getRequest<Request>();
    const response = httpContext.getResponse<Response>();

    // Only process GET/HEAD requests
    if (!CACHEABLE_METHODS.includes(request.method)) {
      return next.handle();
    }

    // Skip SSE endpoints - they stream data and can't have ETags
    if (isSSERequest(request)) {
      return next.handle();
    }

    const ifNoneMatch = request.headers['if-none-match'];

    return next.handle().pipe(
      switchMap(data => {
        // Skip if no data or non-JSON response
        if (data === undefined || data === null) {
          return [data];
        }

        const content = typeof data === 'string' || Buffer.isBuffer(data) ? data : JSON.stringify(data);
        // Preserve the approximate size limit: string length for text and byte length for buffers.
        if (this.maxSize > 0 && content.length > this.maxSize) {
          return [data];
        }

        const etag = generateETag(content, this.weak, this.algorithm);

        // Set ETag header
        response.setHeader('ETag', etag);

        // Check If-None-Match header
        if (ifNoneMatch && etagMatches(etag, ifNoneMatch as string)) {
          // Let Nest/Express perform the final write. Calling response.end() here
          // makes RouterResponseController attempt a second send and log
          // ERR_HTTP_HEADERS_SENT for otherwise valid 304 responses.
          response.status(HttpStatus.NOT_MODIFIED);
          this.logger.debug(`304 Not Modified for ${request.method} ${safeRequestPath(request.originalUrl ?? request.url)}`);
          return of(undefined);
        }

        return [data];
      }),
    );
  }
}

/**
 * @NoETag Decorator
 *
 * Skip ETag generation for specific routes.
 *
 * @example
 * ```typescript
 * @NoETag()
 * @Get('live-data')
 * getLiveData() { ... }
 * ```
 */
export const NO_ETAG_KEY = 'no_etag';
export function NoETag(): MethodDecorator {
  return (
    target: Record<string, unknown>,
    propertyKey: string | symbol,
    descriptor: PropertyDescriptor,
  ) => {
    Reflect.defineMetadata(NO_ETAG_KEY, true, descriptor.value);
    return descriptor;
  };
}

/**
 * ETag-aware interceptor that respects @NoETag decorator
 */
@Injectable()
export class SmartETagInterceptor extends ETagInterceptor {
  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    const handler = context.getHandler();
    const noEtag = Reflect.getMetadata(NO_ETAG_KEY, handler);

    if (noEtag) {
      return next.handle();
    }

    return super.intercept(context, next);
  }
}
