/**
 * MetricsService (#91)
 *
 * Provides typed methods for recording custom metrics.
 * Injected where needed (AI service, gateway, etc.)
 */

import { Injectable } from '@nestjs/common';
import { InjectMetric } from '@willsoto/nestjs-prometheus';
import { Counter, Gauge, Histogram } from 'prom-client';

@Injectable()
export class MetricsService {
  constructor(
    @InjectMetric('http_request_duration_seconds')
    private readonly httpDuration: Histogram,

    @InjectMetric('http_errors_total')
    private readonly httpErrors: Counter,

    @InjectMetric('ws_connections_active')
    private readonly wsConnections: Gauge,

    @InjectMetric('db_query_duration_seconds')
    private readonly dbDuration: Histogram,

    @InjectMetric('ai_generation_duration_seconds')
    private readonly aiDuration: Histogram,

    @InjectMetric('meeting_structuring_duration_seconds')
    private readonly structuringDuration: Histogram,

    @InjectMetric('meeting_audio_stage_duration_seconds')
    private readonly meetingAudioDuration: Histogram,

    @InjectMetric('meeting_audio_admissions_total')
    private readonly meetingAudioAdmissions: Counter,

    @InjectMetric('storage_quota_check_bypass_total')
    private readonly storageQuotaBypass: Counter,
  ) {}

  // ── HTTP ──────────────────────────────────────────────────────────────────

  recordHttpRequest(method: string, path: string, status: number, durationSec: number): void {
    const normalizedPath = this.normalizePath(path);
    this.httpDuration.observe(
      { method, path: normalizedPath, status: String(status) },
      durationSec,
    );

    if (status >= 400) {
      this.httpErrors.inc({ method, path: normalizedPath, status: String(status) });
    }
  }

  // ── WebSocket ─────────────────────────────────────────────────────────────

  wsConnectionOpened(): void {
    this.wsConnections.inc();
  }

  wsConnectionClosed(): void {
    this.wsConnections.dec();
  }

  // ── Database ──────────────────────────────────────────────────────────────

  recordDbQuery(operation: string, entity: string, durationSec: number): void {
    this.dbDuration.observe({ operation, entity }, durationSec);
  }

  // ── AI Generation ─────────────────────────────────────────────────────────

  recordAiGeneration(provider: string, diagramType: string, durationSec: number): void {
    this.aiDuration.observe({ provider, diagram_type: diagramType }, durationSec);
  }

  // ── Meeting Structuring ───────────────────────────────────────────────────

  recordMeetingStructuring(strategy: string, durationSec: number): void {
    this.structuringDuration.observe({ strategy }, durationSec);
  }

  recordMeetingAudioDuration(
    stage: 'admission' | 'queue_age_at_claim' | 'worker_attempt' | 'completion_age',
    durationSec: number,
  ): void {
    this.meetingAudioDuration.observe({ stage }, durationSec);
  }

  recordMeetingAudioAdmission(result: string): void {
    this.meetingAudioAdmissions.inc({ result });
  }

  // ── Storage ───────────────────────────────────────────────────────────────

  /** #1010: Increment when storage quota check is bypassed due to a DB failure */
  recordStorageQuotaCheckBypass(userId: string): void {
    this.storageQuotaBypass.inc({ userId });
  }

  // ── Private helpers ───────────────────────────────────────────────────────

  /** Normalize path to prevent high cardinality (strip UUIDs) */
  private normalizePath(path: string): string {
    return path
      .replace(/\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/gi, '/:id')
      .replace(/\?.*$/, '');
  }
}
