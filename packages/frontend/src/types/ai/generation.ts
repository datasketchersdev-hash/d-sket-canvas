/**
 * @module types/ai/generation
 * @description Core AI generation request/response types.
 *
 * Types in this module are candidates for SDK extraction (`@d-sket/ai-diagram-sdk`).
 * They are framework-agnostic and describe the generation protocol.
 *
 * @see https://git.data-sketchers.dev/d-sket/core/d-sket-canvas/-/issues/918
 */

import type { CanvasNode, CanvasEdge } from '../canvas';

/**
 * Supported diagram types for AI generation.
 *
 * - `'auto'` -- AI analyzes the prompt and selects the best type
 * - `'custom'` -- freeform layout, no specific algorithm applied
 *
 * @public
 */
export type DiagramType = 'auto' | 'mindmap' | 'flowchart' | 'architecture' | 'timeline' | 'orgchart' | 'sequence' | 'erd' | 'wireframe' | 'process' | 'custom';

/**
 * Confidence level labels derived from numeric confidence
 */
export type RecommendConfidenceLabel = 'strong' | 'recommend' | 'reference';

/**
 * Response from AI diagram type recommendation endpoint
 * POST /ai/recommend-type
 */
export interface RecommendTypeResponse {
  recommendedType: DiagramType;
  confidence: number;
  reasoning: string;
}

/**
 * Visual style presets for generated diagrams.
 * @public
 */
export type DiagramStyle = 'minimal' | 'detailed' | 'colorful' | 'professional' | 'sketch' | 'dark' | 'light';

/**
 * Supported languages for AI generation
 */
export type Language = 'en' | 'ko' | 'ja' | 'zh' | 'es' | 'fr' | 'de';

/**
 * Detail level for AI generation
 * - simple: fewer nodes, concise labels
 * - normal: balanced output (default)
 * - detailed: more nodes, richer descriptions (costs extra credits)
 */
export type DetailLevel = 'simple' | 'normal' | 'detailed';

/**
 * Request payload for AI generation
 */
export interface GenerateRequest {
  prompt: string;
  diagramType: DiagramType;
  style?: DiagramStyle;
  maxNodes?: number;
  canvasId?: string;
  language?: Language;
  /** BYOK 프로바이더 ('anthropic' | 'openai' | 'gemini') — undefined 시 서버 기본값 사용 */
  provider?: string;
  /** 프로바이더별 모델 ID — undefined 시 서버 기본값 사용 */
  model?: string;
  /** 생성 디테일 레벨 — undefined 시 서버 기본값('normal') 사용 */
  detailLevel?: DetailLevel;
}

/**
 * Response from AI generation start
 * Aligned with backend GenerateResponseDto
 */
export interface GenerateResponse {
  taskId: string;
  status: GenerationStatusType;
  estimatedCredits: number;
  estimatedTimeSeconds: number;
  createdAt: string;
  canvasId?: string;
  streamUrl?: string;
}

/**
 * Generation task status
 */
export type GenerationStatusType = 'pending' | 'processing' | 'completed' | 'failed' | 'cancelled';

/**
 * Generation request summary (matches backend GenerationRequestSummaryDto)
 */
export interface GenerationRequestSummary {
  prompt: string;
  diagramType: DiagramType;
  style?: DiagramStyle;
  maxNodes?: number;
  language?: Language;
}

/**
 * Generation progress information (matches backend GenerationProgressDto)
 */
export interface GenerationProgress {
  percentage: number;
  currentStep: string;
  totalSteps: number;
  currentStepNumber: number;
}

/**
 * Generation result preview (matches backend GenerationResultPreviewDto)
 */
export interface GenerationResultPreview {
  nodeCount: number;
  edgeCount: number;
  canvasId?: string;
  thumbnailUrl?: string;
}

/**
 * Generation error details (matches backend GenerationErrorDto)
 */
export interface GenerationError {
  code: string;
  message: string;
  details?: Record<string, unknown>;
}

/**
 * Generation status response (matches backend GenerationStatusDto)
 */
export interface GenerationStatus {
  taskId: string;
  userId: string;
  status: GenerationStatusType;
  request: GenerationRequestSummary;
  progress?: GenerationProgress;
  result?: GenerationResultPreview;
  error?: GenerationError;
  creditsUsed: number;
  createdAt: string;
  startedAt?: string;
  completedAt?: string;
}

/**
 * Generated canvas result -- the final output of AI diagram generation.
 * Contains positioned nodes, connecting edges, and credit cost.
 * @public
 */
export interface GeneratedCanvas {
  nodes: CanvasNode[];
  edges: CanvasEdge[];
  creditsUsed: number;
}

/**
 * AI generation options used by the store
 */
export interface GenerateOptions {
  diagramType: DiagramType;
  style?: DiagramStyle;
  maxNodes?: number;
  canvasId?: string;
  language?: Language;
  /** BYOK 프로바이더 ('anthropic' | 'openai' | 'gemini') — undefined 시 서버 기본값 사용 */
  provider?: string;
  /** 프로바이더별 모델 ID — undefined 시 서버 기본값 사용 */
  model?: string;
  /** 생성 디테일 레벨 — undefined 시 서버 기본값('normal') 사용 */
  detailLevel?: DetailLevel;
  /**
   * 뷰포트 기준 배치 오프셋. 호출자가 getViewport()로 계산한 뷰포트 중심 좌표를 전달하면
   * aiStore의 기본 로직(최우측 노드 + 200px) 대신 이 값을 사용합니다.
   * 전달하지 않으면 기존 동작 유지.
   */
  placementOffset?: { x: number; y: number };
}
