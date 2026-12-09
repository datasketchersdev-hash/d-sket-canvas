/**
 * MetricsInterceptor (#91)
 *
 * Global HTTP interceptor that records request duration and error metrics.
 * Applied globally via APP_INTERCEPTOR or per-controller.
 */

import { Injectable, NestInterceptor, ExecutionContext, CallHandler } from '@nestjs/common';
import { Observable, tap, catchError, throwError } from 'rxjs';
import { MetricsService } from './metrics.service';
import { safeRequestPath } from '../utils/safe-request-path';

@Injectable()
export class MetricsInterceptor implements NestInterceptor {
  constructor(private readonly metricsService: MetricsService) {}

  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    if (context.getType() !== 'http') return next.handle();

    const request = context.switchToHttp().getRequest();
    const response = context.switchToHttp().getResponse();
    const method = request.method;
    const path = request.route?.path ?? safeRequestPath(request.originalUrl ?? request.url);
    const start = process.hrtime.bigint();

    return next.handle().pipe(
      tap(() => {
        const durationNs = Number(process.hrtime.bigint() - start);
        const durationSec = durationNs / 1e9;
        this.metricsService.recordHttpRequest(method, path, response.statusCode, durationSec);
      }),
      catchError(error => {
        const durationNs = Number(process.hrtime.bigint() - start);
        const durationSec = durationNs / 1e9;
        const status = error?.status ?? error?.getStatus?.() ?? 500;
        this.metricsService.recordHttpRequest(method, path, status, durationSec);
        return throwError(() => error);
      }),
    );
  }
}
