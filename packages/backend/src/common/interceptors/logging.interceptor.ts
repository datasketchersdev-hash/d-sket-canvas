import { Injectable, NestInterceptor, ExecutionContext, CallHandler, Logger } from '@nestjs/common';
import { Observable } from 'rxjs';
import { tap } from 'rxjs/operators';
import { Request, Response } from 'express';
import { v4 as uuidv4 } from 'uuid';
import { isSSERequest } from '../sse/sse-request.util';
import { safeRequestPath } from '../utils/safe-request-path';

/** Paths that generate too much probe noise — skip detailed logging */
const SKIP_LOG_PATHS: RegExp[] = [
  /^\/api\/v1\/health(\/|$)/,
  /^\/health(\/|$)/,
  /^\/metrics(\/|$)/,
];

@Injectable()
export class LoggingInterceptor implements NestInterceptor {
  private readonly logger = new Logger('HTTP');

  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    const ctx = context.switchToHttp();
    const request = ctx.getRequest<Request>();
    const response = ctx.getResponse<Response>();

    // ── Skip SSE streams (streaming response, setHeader would fail) ─────────
    if (isSSERequest(request)) {
      return next.handle();
    }

    // ── Skip health/metrics probe endpoints ──────────────────────────────────
    const path = safeRequestPath(request.originalUrl ?? request.url);
    if (SKIP_LOG_PATHS.some(re => re.test(path))) {
      return next.handle();
    }

    // ── Request ID ───────────────────────────────────────────────────────────
    const requestId = uuidv4();
    request.headers['x-request-id'] = requestId;
    response.setHeader('x-request-id', requestId);

    const { method } = request;
    const startTime = Date.now();

    // ── Structured incoming log ───────────────────────────────────────────────
    this.logger.log(`→ ${method} ${path} | reqId=${requestId}`);

    return next.handle().pipe(
      tap({
        next: (): void => {
          const duration = Date.now() - startTime;
          const status = response.statusCode;

          // Structured single-line response log
          this.logger.log(`← ${method} ${path} ${status} ${duration}ms | reqId=${requestId}`);
        },
        error: (error: { status?: number }): void => {
          const duration = Date.now() - startTime;
          const status = error?.status ?? 500;

          this.logger.error(
            `← ${method} ${path} ${status} ${duration}ms | reqId=${requestId}`,
          );
        },
      }),
    );
  }
}
