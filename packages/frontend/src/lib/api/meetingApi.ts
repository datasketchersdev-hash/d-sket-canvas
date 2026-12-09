/**
 * Meeting API — REST 클라이언트 (WS ack 불안정 문제 해결을 위한 REST 전환)
 */

import { api } from './client';
import type { MeetingSummary } from '@/store/meetingStore';

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

export interface MeetingStartRequest {
  canvasId: string;
  title: string;
  language: string;
  options: {
    transcriptEnabled: boolean;
    summaryEnabled: boolean;
    mindmapMode?: boolean;
    agendaMode?: boolean;
  };
}

export interface MeetingStartResponse {
  id: string;
  status: string;
  summary?: MeetingSummary | null;
  creditsUsed?: number;
}

export interface MeetingSessionResponse {
  id: string;
  status: string;
  summary?: MeetingSummary | null;
}

export interface MeetingTranscriptRequest {
  text: string;
  startMs: number;
  endMs: number;
  confidence?: number;
  /** #53: Idempotency key for offline sync dedup */
  idempotencyKey?: string;
  mindmapMode?: boolean;
}

// ---------------------------------------------------------------------------
// API
// ---------------------------------------------------------------------------

export const meetingApi = {
  /** POST /meeting/start — 세션 생성 */
  start: async (data: MeetingStartRequest): Promise<MeetingStartResponse> => {
    return api.post<MeetingStartResponse>('/meeting/start', data);
  },

  /** POST /meeting/:sessionId/end — 세션 종료 + AI 요약 트리거 */
  end: async (sessionId: string): Promise<MeetingSessionResponse> => {
    return api.post<MeetingSessionResponse>(`/meeting/${sessionId}/end`, undefined, { timeout: 90_000 });
  },

  /** GET /meeting/:sessionId — 세션 상태/요약 조회 */
  get: async (sessionId: string): Promise<MeetingSessionResponse> => {
    return api.get<MeetingSessionResponse>(`/meeting/${sessionId}`);
  },

  /** POST /meeting/:sessionId/pause */
  pause: async (sessionId: string): Promise<{ id: string; status: string }> => {
    return api.post<{ id: string; status: string }>(`/meeting/${sessionId}/pause`);
  },

  /** POST /meeting/:sessionId/resume */
  resume: async (sessionId: string): Promise<{ id: string; status: string }> => {
    return api.post<{ id: string; status: string }>(`/meeting/${sessionId}/resume`);
  },

  /** POST /meeting/:sessionId/transcript — 전사본 전송 */
  addTranscript: async (
    sessionId: string,
    data: MeetingTranscriptRequest,
  ): Promise<{ success: boolean }> => {
    return api.post<{ success: boolean }>(`/meeting/${sessionId}/transcript`, data);
  },
};
