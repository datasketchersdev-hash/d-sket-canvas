/**
 * AI Generation API — 다이어그램 생성, SSE 스트리밍, 템플릿, 히스토리
 */

import { api, getAccessToken } from './client';
import { loggers } from '../logger';
import { sseEventSchema } from './sseSchema';
import { connectSSE } from './sseClient';
import type {
  GenerateRequest,
  GenerateResponse,
  GenerationStatus,
  CreditEstimate,
  EstimateRequest,
  Template,
  HistoryParams,
  HistoryResponse,
  SSEEventData,
  RecommendTypeResponse,
} from '@/types/ai';
import { API_BASE_URL } from './constants';

export const aiApi = {
  /**
   * Start AI generation and return task ID
   * FE-AI-STUCK-001: signal 파라미터 추가 → AbortController + timeout 지원
   */
  generate: async (data: GenerateRequest, signal?: AbortSignal): Promise<GenerateResponse> => {
    const body: GenerateRequest = { ...data };
    if (!body.provider) delete body.provider;
    if (!body.model) delete body.model;
    return api.post<GenerateResponse>('/ai/generate', body, { signal });
  },

  /**
   * Subscribe to SSE stream for real-time progress updates
   * #816: EventSource → fetch+ReadableStream 으로 교체.
   * #950: lastSeq 파라미터 추가 — 재연결 시 ?lastSeq=N 쿼리스트링으로 전달.
   * #1108: connectSSE 공용 클라이언트로 위임.
   */
  streamProgress: (
    taskId: string,
    onMessage?: (data: SSEEventData) => void,
    onError?: (error: Event) => void,
    lastSeq?: number,
  ): { close: () => void } => {
    const token = getAccessToken();
    return connectSSE<SSEEventData>({
      url: `${API_BASE_URL}/ai/generate/${taskId}/stream`,
      headers: token ? { Authorization: `Bearer ${token}` } : {},
      lastSeq,
      parse: (raw) => {
        const parsed = sseEventSchema.safeParse(raw);
        if (!parsed.success) {
          // #1161: JSON.stringify so browser console shows actual values (not [Object])
          loggers.ai.error(
            '[SSE-SCHEMA] Invalid SSE message shape\n' +
            'issues: ' + JSON.stringify(parsed.error.issues, null, 2) + '\n' +
            'raw: ' + JSON.stringify(raw, null, 2)
          );
          // Deliver a synthetic error event then skip (throw = sseClient non-fatal skip)
          onMessage?.({ type: 'error', error: 'Invalid server response' } as SSEEventData);
          throw new Error('Invalid SSE message shape');
        }
        return parsed.data as SSEEventData;
      },
      onMessage: (data) => onMessage?.(data),
      onError: () => onError?.(new Event('error')),
    });
  },

  getStatus: async (taskId: string): Promise<GenerationStatus> => {
    return api.get<GenerationStatus>(`/ai/generate/${taskId}/status`);
  },

  cancel: async (taskId: string): Promise<void> => {
    return api.post(`/ai/generate/${taskId}/cancel`);
  },

  estimate: async (data: EstimateRequest): Promise<CreditEstimate> => {
    const params = new URLSearchParams();
    params.set('diagramType', data.diagramType);
    if (data.style) params.set('style', data.style);
    if (data.maxNodes) params.set('maxNodes', String(data.maxNodes));
    if (data.promptLength) params.set('promptLength', String(data.promptLength));
    if (data.detailLevel) params.set('detailLevel', data.detailLevel);
    return api.get<CreditEstimate>(`/ai/estimate?${params.toString()}`);
  },

  getTemplates: async (): Promise<Template[]> => {
    const response = await api.get<{ templates: Template[] }>('/ai/templates');
    return response.templates;
  },

  getHistory: async (params?: HistoryParams): Promise<HistoryResponse> => {
    const queryParams = new URLSearchParams();
    if (params?.page) queryParams.set('page', String(params.page));
    if (params?.limit) queryParams.set('limit', String(params.limit));
    if (params?.status) queryParams.set('status', params.status);
    const query = queryParams.toString();
    return api.get<HistoryResponse>(`/ai/history${query ? `?${query}` : ''}`);
  },

  getGeneration: async (taskId: string): Promise<GenerationStatus> => {
    return api.get<GenerationStatus>(`/ai/generate/${taskId}`);
  },

  /** AI-GEN-001: 2-pass 다이어그램 타입 추천 */
  recommendDiagramType: async (prompt: string): Promise<RecommendTypeResponse> => {
    return api.post<RecommendTypeResponse>('/ai/recommend-type', { prompt });
  },

  /** AI-GEN-003: 대화형 AI 채팅 */
  chatGenerate: async (data: {
    message: string;
    history?: { role: 'user' | 'assistant'; content: string }[];
    canvasId?: string;
    selectedContext?: string;
    diagramType?: string;
    style?: string;
    language?: string;
    mode?: 'expand' | 'new' | 'modify' | 'sort' | 'chat';
  }): Promise<GenerateResponse> => {
    return api.post<GenerateResponse>('/ai/chat', data);
  },

  /** #63: AI Vision analysis */
  analyzeImage: async (data: {
    imageBase64: string;
    prompt?: string;
    selectedContext?: string;
    language?: string;
  }): Promise<{
    description: string;
    suggestions: string[];
    detectedElements: string[];
    creditsUsed: number;
  }> => {
    return api.post('/ai/analyze', data);
  },

  /** #1177: Refine existing canvas with natural language instruction */
  refine: async (data: {
    instruction: string;
    currentNodes: unknown[];
    currentEdges?: unknown[];
    canvasId?: string;
    diagramType?: string;
    language?: string;
    provider?: string;
    model?: string;
  }): Promise<GenerateResponse> => {
    return api.post<GenerateResponse>('/ai/generate/refine', data);
  },
};

/**
 * Default prompt templates (fallback when API is unavailable)
 */
export const defaultTemplates: Template[] = [
  {
    id: '550e8400-e29b-41d4-a716-446655440001',
    name: 'Project Brainstorming',
    description: 'Generate a mind map for project brainstorming and idea exploration',
    diagramType: 'mindmap',
    prompt:
      'Create a comprehensive mind map for brainstorming ideas about [YOUR TOPIC]. Include main themes, sub-topics, and actionable items.',
    category: 'productivity',
  },
  {
    id: '550e8400-e29b-41d4-a716-446655440002',
    name: 'User Flow Design',
    description: 'Design user flow for web or mobile applications',
    diagramType: 'flowchart',
    prompt:
      'Create a user flow diagram for [YOUR FEATURE]. Include entry points, decision points, user actions, and outcomes.',
    category: 'design',
  },
  {
    id: '550e8400-e29b-41d4-a716-446655440003',
    name: 'Microservices Architecture',
    description: 'Design microservices system architecture',
    diagramType: 'architecture',
    prompt:
      'Create a microservices architecture diagram for [YOUR SYSTEM]. Include services, databases, message queues, and API gateways.',
    category: 'engineering',
  },
  {
    id: '550e8400-e29b-41d4-a716-446655440004',
    name: 'Project Timeline',
    description: 'Create project timeline with milestones',
    diagramType: 'timeline',
    prompt:
      'Create a project timeline for [YOUR PROJECT]. Include phases, milestones, deliverables, and estimated durations.',
    category: 'planning',
  },
  {
    id: '550e8400-e29b-41d4-a716-446655440005',
    name: 'Organization Chart',
    description: 'Create company or team organization chart',
    diagramType: 'orgchart',
    prompt:
      'Create an organization chart for [YOUR ORGANIZATION]. Include departments, teams, reporting structures, and key roles.',
    category: 'business',
  },
];
