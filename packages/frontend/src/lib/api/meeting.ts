/**
 * Meeting History API
 *
 * 과거 회의 목록 조회, 회의별 전사본, 회의 시점 캔버스 스냅샷 조회
 * Backend endpoints:
 *   GET  /meeting/history/:canvasId          — 캔버스 회의 목록 (페이지네이션)
 *   GET  /meeting/:sessionId/transcripts     — 전사본 목록
 *   GET  /meeting/:sessionId/structuring-events — 저장된 구조화 실행 기록
 *   GET  /meeting/:sessionId/snapshot        — 회의 종료 시점 캔버스 상태
 */

import { api, apiRequest } from './client';
import type { CanvasNode, CanvasEdge } from '@/types';
import type { Viewport } from '@xyflow/react';

// ── FE Types ──────────────────────────────────────────────────────────────────

export interface MeetingHistoryItem {
  sessionId: string;
  canvasId: string;
  title: string;
  /** 회의 상태: completed = 정상 종료, aborted = 비정상 종료 */
  status: 'completed' | 'aborted';
  sessionStatus?: string;
  agendaMode?: boolean;
  language: string;
  startedAt: string;    // ISO 8601
  endedAt: string | null;
  durationSeconds: number;
  structuringCount: number;
  transcriptCount: number;
  creditsUsed: number;
  summary: MeetingHistorySummary | null;
  /** 스냅샷 존재 여부 (1 = 있음, null = 없음) */
  snapshotVersion: number | null;
}

export interface MeetingHistorySummary {
  decisions: string[];
  nextActions: string[];
  openIssues: string[];
}

interface LegacyMeetingStructuringEvent {
  id: string;
  offsetMs?: number;
  addedNodeCount?: number;
  modifiedNodeCount?: number;
  removedNodeCount?: number;
  sessionId?: string;
  runIndex?: number;
  createdAt?: string;
  result?: undefined;
}

export interface MeetingStructuringResult {
  additions?: { id: string; type: 'node' | 'edge' }[];
  modifications?: { id: string }[];
  removals?: string[];
  runIndex?: number;
}

export interface SavedMeetingStructuringRun {
  id: string;
  sessionId: string;
  runIndex: number;
  result: MeetingStructuringResult;
  createdAt: string;
  canvasVersion?: number;
}

export type MeetingStructuringEvent = SavedMeetingStructuringRun | LegacyMeetingStructuringEvent;

export interface MeetingSnapshot {
  sessionId: string;
  snapshotVersion: number;
  takenAt: string;
  nodes: CanvasNode[];
  edges: CanvasEdge[];
  viewport: Viewport;
}

export interface MeetingTranscriptItem {
  id: string;
  sessionId: string;
  speakerId: string | null;
  speakerName: string | null;
  speakerColor: string | null;
  text: string;
  startMs: number;
  endMs: number;
  confidence: number;
  isStructured: boolean;
  createdAt: string;
}

export interface MeetingAgendaTopic {
  id?: string;
  label: string;
  refs: string[];
  details: Array<{ id?: string; label: string; relation: string; direction: 'in' | 'out'; refs: string[] }>;
  check?: { label: string; refs: string[] };
  insight?: { implication: string; rationale: string; question: string; refs: string[] };
}

export interface MeetingAgendaDiagram {
  generatedAt: string;
  revision?: number;
  canvasVersion?: number;
  topics: MeetingAgendaTopic[];
}

// ── Backend response shape (different from FE types) ─────────────────────────

interface BackendHistoryItem {
  id: string;
  canvasId: string;
  title: string;
  status: string;
  agendaMode?: boolean;
  language: string;
  totalDurationSeconds: number;
  transcriptCount: number;
  creditsUsed: number;
  hasDiagramSnapshot: boolean;
  hasSummary: boolean;
  summary: MeetingHistorySummary | null;
  startedAt: string | null;
  endedAt: string | null;
  createdAt: string;
}

// ── Field mapping adapter ─────────────────────────────────────────────────────

function adaptHistoryItem(s: BackendHistoryItem): MeetingHistoryItem {
  return {
    sessionId: s.id,
    canvasId: s.canvasId,
    title: s.title,
    // BE: ended → completed; waiting/active/paused → aborted
    status: s.status === 'ended' ? 'completed' : 'aborted',
    sessionStatus: s.status,
    ...(s.agendaMode ? { agendaMode: true } : {}),
    language: s.language,
    startedAt: s.startedAt ? String(s.startedAt) : new Date(s.createdAt).toISOString(),
    endedAt: s.endedAt ? String(s.endedAt) : null,
    durationSeconds: s.totalDurationSeconds ?? 0,
    // Structuring events not yet persisted — tracked in-session only
    structuringCount: 0,
    transcriptCount: s.transcriptCount ?? 0,
    creditsUsed: s.creditsUsed ?? 0,
    summary: s.summary ?? null,
    snapshotVersion: s.hasDiagramSnapshot ? 1 : null,
  };
}

// ── API client ────────────────────────────────────────────────────────────────

export const meetingHistoryApi = {
  /**
   * 캔버스에 속한 과거 회의 목록을 최신순으로 반환
   */
  getHistory: async (canvasId: string): Promise<MeetingHistoryItem[]> => {
    const res = await api.get<{ items: BackendHistoryItem[] }>(
      `/meeting/history/${canvasId}`,
    );
    return res.items.map(adaptHistoryItem);
  },

  /**
   * 특정 회의의 전사본 목록 (startMs 오름차순)
   */
  getTranscripts: (sessionId: string): Promise<MeetingTranscriptItem[]> =>
    api.get<MeetingTranscriptItem[]>(`/meeting/${sessionId}/transcripts`),

  getAgendaDiagram: (sessionId: string) =>
    api.get<MeetingAgendaDiagram | null>(`/meeting/${sessionId}/agenda-diagram`),

  getStructuringRuns: (sessionId: string): Promise<MeetingStructuringEvent[]> =>
    api.get<MeetingStructuringEvent[]>(`/meeting/${sessionId}/structuring-events`),

  downloadMarkdown: async (item: MeetingHistoryItem): Promise<void> => {
    const markdown = await api.get<string>(`/meeting/${item.sessionId}/export/markdown`);
    const blob = new Blob([markdown], { type: 'text/markdown; charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${meetingMinutesFilename(item.title)}.md`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  },

  /**
   * 회의 종료 시점의 캔버스 스냅샷
   */
  getSnapshot: (sessionId: string): Promise<MeetingSnapshot> =>
    api.get<MeetingSnapshot>(`/meeting/${sessionId}/snapshot`),
};

function meetingMinutesFilename(title: string): string {
  return (
    title
      .normalize('NFKD')
      .replace(/[^\w\s-]/g, '')
      .trim()
      .toLowerCase()
      .replace(/\s+/g, '-')
      .replace(/-+/g, '-')
      .slice(0, 80) || 'meeting-minutes'
  );
}

export default meetingHistoryApi;

// ── #952: Relation Extraction API ────────────────────────────────────────────

export interface RelationEntity {
  id: string;
  label: string;
  type: 'person' | 'system' | 'task' | 'decision' | 'feature' | 'concept';
  description?: string;
}

export interface RelationEdge {
  id: string;
  source: string;
  target: string;
  label: string;
}

export interface SuggestedNode {
  id: string;
  type: string;
  x: number;
  y: number;
  width: number;
  height: number;
  data: Record<string, unknown>;
}

export interface SuggestedEdge {
  id: string;
  fromNode: string;
  toNode: string;
  label?: string;
  fromSide?: string;
  toSide?: string;
}

export interface RelationExtractionResult {
  entities: RelationEntity[];
  relations: RelationEdge[];
  suggestedNodes: SuggestedNode[];
  suggestedEdges: SuggestedEdge[];
}

export const meetingRelationApi = {
  extractRelations: (sessionId: string): Promise<RelationExtractionResult> =>
    api.post<RelationExtractionResult>(`/meeting/${sessionId}/extract-relations`, {}),
};

// ── Recording API ─────────────────────────────────────────────────────────────

export interface MeetingRecordingResponse {
  url: string;
}

export interface MeetingRecordingUploadUrlResponse {
  uploadUrl: string;
  objectKey: string;
  expiresIn: number;
  contentType?: string;
}

export interface MeetingRecordingCommitPayload {
  objectKey?: string;
  mimeType?: string;
  sizeBytes?: number;
}

export const meetingRecordingApi = {
  /**
   * 녹음 파일 업로드 (multipart/form-data, field: recording)
   * POST /meeting/:sessionId/recording
   */
  uploadRecording: async (sessionId: string, file: Blob): Promise<void> => {
    const formData = new FormData();
    formData.append('recording', file, 'recording.webm');
    await apiRequest<void>(`/meeting/${sessionId}/recording`, {
      method: 'POST',
      body: formData,
    });
  },

  /**
   * 녹음 직접 업로드용 Presigned URL 발급
   * POST /meeting/:sessionId/recording/upload-url
   */
  getRecordingUploadUrl: (
    sessionId: string,
    mimeType?: string,
  ): Promise<MeetingRecordingUploadUrlResponse> =>
    api.post<MeetingRecordingUploadUrlResponse>(`/meeting/${sessionId}/recording/upload-url`, {
      mimeType,
    }),

  /**
   * 직접 업로드 후 commit
   * POST /meeting/:sessionId/recording/commit
   */
  commitRecordingUpload: async (
    sessionId: string,
    payload: MeetingRecordingCommitPayload,
  ): Promise<void> => {
    await api.post<void>(`/meeting/${sessionId}/recording/commit`, payload);
  },

  /**
   * 녹음 파일 URL 조회
   * GET /meeting/:sessionId/recording → { url: string }
   */
  getRecordingUrl: (sessionId: string): Promise<MeetingRecordingResponse> =>
    api.get<MeetingRecordingResponse>(`/meeting/${sessionId}/recording`),
};

// ── Template types ────────────────────────────────────────────────────────────

export interface MeetingTemplate {
  id: string;
  canvasId: string;
  name: string;
  description: string | null;
  options: {
    language?: string;
    transcriptEnabled?: boolean;
    summaryEnabled?: boolean;
    mindmapMode?: boolean;
    diarizationEnabled?: boolean;
  };
  recurrence: 'none' | 'daily' | 'weekly' | 'biweekly' | 'monthly';
  carryOpenIssues: boolean;
  lastSessionId: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface TemplateStartingState {
  template: MeetingTemplate;
  carryoverNodes: Array<Record<string, unknown>>;
  openIssues: string[];
}

// ── Template API client ───────────────────────────────────────────────────────

export const meetingTemplateApi = {
  /** 캔버스에 속한 템플릿 목록 */
  getByCanvas: (canvasId: string): Promise<MeetingTemplate[]> =>
    api.get<MeetingTemplate[]>(`/meeting/templates/canvas/${canvasId}`),

  /** 템플릿 시작 상태 (캐리오버 노드 포함) */
  buildStartingState: (templateId: string): Promise<TemplateStartingState> =>
    api.get<TemplateStartingState>(`/meeting/templates/${templateId}/start`),

  /** 회의 종료 후 템플릿에 세션 연결 (다음 캐리오버용) */
  linkSession: (templateId: string, sessionId: string): Promise<void> =>
    api.post<void>(`/meeting/templates/${templateId}/link/${sessionId}`, {}),
};
