/**
 * MetricsModule (#91)
 *
 * Prometheus metrics for API performance monitoring.
 * Exposes /metrics endpoint for Prometheus scraping.
 *
 * Metrics:
 * - http_request_duration_seconds (histogram) — HTTP response time
 * - http_errors_total (counter) — HTTP error count by status
 * - ws_connections_active (gauge) — WebSocket concurrent connections
 * - db_query_duration_seconds (histogram) — Database query time
 * - ai_generation_duration_seconds (histogram) — AI generation time
 * - meeting_structuring_duration_seconds (histogram) — Meeting structuring time
 */

import { Module } from '@nestjs/common';
import {
  PrometheusModule,
  makeHistogramProvider,
  makeCounterProvider,
  makeGaugeProvider,
} from '@willsoto/nestjs-prometheus';
import { MetricsService } from './metrics.service';
import { MetricsInterceptor } from './metrics.interceptor';

@Module({
  imports: [
    PrometheusModule.register({
      path: '/metrics',
      defaultMetrics: { enabled: true },
    }),
  ],
  providers: [
    MetricsService,
    MetricsInterceptor,

    // HTTP request duration
    makeHistogramProvider({
      name: 'http_request_duration_seconds',
      help: 'HTTP request duration in seconds',
      labelNames: ['method', 'path', 'status'],
      buckets: [0.01, 0.05, 0.1, 0.25, 0.5, 1, 2.5, 5, 10],
    }),

    // HTTP errors
    makeCounterProvider({
      name: 'http_errors_total',
      help: 'Total HTTP errors by status code',
      labelNames: ['method', 'path', 'status'],
    }),

    // WebSocket connections
    makeGaugeProvider({
      name: 'ws_connections_active',
      help: 'Active WebSocket connections',
    }),

    // DB query duration
    makeHistogramProvider({
      name: 'db_query_duration_seconds',
      help: 'Database query duration in seconds',
      labelNames: ['operation', 'entity'],
      buckets: [0.001, 0.005, 0.01, 0.05, 0.1, 0.5, 1],
    }),

    // AI generation duration
    makeHistogramProvider({
      name: 'ai_generation_duration_seconds',
      help: 'AI canvas generation duration in seconds',
      labelNames: ['provider', 'diagram_type'],
      buckets: [1, 2, 5, 10, 20, 30, 60],
    }),

    // Meeting structuring duration
    makeHistogramProvider({
      name: 'meeting_structuring_duration_seconds',
      help: 'Meeting transcript structuring duration in seconds',
      labelNames: ['strategy'],
      buckets: [0.5, 1, 2, 5, 10, 20],
    }),

    makeHistogramProvider({
      name: 'meeting_audio_stage_duration_seconds',
      help: 'Meeting audio time in admission, at claim, during an attempt, or until completion',
      labelNames: ['stage'],
      buckets: [0.025, 0.05, 0.1, 0.25, 0.5, 1, 1.5, 2, 3, 4, 8, 15, 30, 60],
    }),
    makeCounterProvider({
      name: 'meeting_audio_admissions_total',
      help: 'Meeting audio queue admissions by bounded result code',
      labelNames: ['result'],
    }),

    // #1010: Storage quota check bypass counter
    // Incremented whenever the DB quota check fails and upload is allowed anyway.
    makeCounterProvider({
      name: 'storage_quota_check_bypass_total',
      help: 'Total file uploads where storage quota check was bypassed due to DB failure',
      labelNames: ['userId'],
    }),
  ],
  exports: [MetricsService, MetricsInterceptor],
})
export class MetricsModule {}
