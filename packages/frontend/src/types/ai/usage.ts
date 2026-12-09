/**
 * AI Usage Types — history, statistics, metadata for UI display
 */

import type { DiagramType, DiagramStyle, GenerationStatusType, Language } from './generation';

/**
 * Generation history item
 * Aligned with backend GenerationHistoryItemDto
 */
export interface GenerationHistoryItem {
  id?: string;
  taskId: string;
  prompt: string;
  diagramType: DiagramType;
  status: GenerationStatusType;
  creditsUsed: number;
  canvasId?: string;
  canvasName?: string;
  thumbnailUrl?: string;
  nodeCount?: number;
  edgeCount?: number;
  errorMessage?: string;
  createdAt: string;
  completedAt?: string;
  durationMs?: number;
}

/**
 * History query parameters
 */
export interface HistoryParams {
  page?: number;
  limit?: number;
  status?: GenerationStatusType;
}

/**
 * History pagination metadata (matches backend PaginationMetaDto)
 */
export interface HistoryPagination {
  page: number;
  limit: number;
  total: number;
  totalPages: number;
  hasNext: boolean;
  hasPrevious: boolean;
}

/**
 * History response (matches backend GenerationHistoryDto)
 */
export interface HistoryResponse {
  items: GenerationHistoryItem[];
  meta: HistoryPagination;
  totalCreditsUsed: number;
  totalGenerations: number;
}

/**
 * Alias for HistoryResponse (backward compat)
 */
export type GenerationHistory = HistoryResponse;

/**
 * Usage period type
 */
export type UsagePeriod = 'day' | 'week' | 'month';

/**
 * Usage by diagram type (matches backend UsageByDiagramTypeDto)
 */
export interface UsageByDiagramType {
  diagramType: DiagramType;
  count: number;
  creditsUsed: number;
  percentage: number;
}

/**
 * Daily usage data point (matches backend DailyUsageDto)
 */
export interface DailyUsage {
  date: string; // YYYY-MM-DD
  creditsUsed: number;
  generationCount: number;
}

/**
 * Usage overview (matches backend UsageOverviewDto)
 */
export interface UsageOverview {
  totalCreditsUsed: number;
  totalGenerations: number;
  successfulGenerations: number;
  failedGenerations: number;
  successRate: number;
  averageCreditsPerGeneration: number;
  averageGenerationTimeSeconds: number;
}

/**
 * Usage trend comparison (matches backend UsageTrendDto)
 */
export interface UsageTrend {
  currentPeriod: number;
  previousPeriod: number;
  percentageChange: number;
  trend: 'up' | 'down' | 'stable';
}

/**
 * Most used template information (matches backend MostUsedTemplateDto)
 */
export interface MostUsedTemplate {
  templateId: string;
  templateName: string;
  usageCount: number;
}

/**
 * Usage statistics (matches backend UsageStatsDto)
 */
export interface UsageStats {
  userId: string;
  period: UsagePeriod;
  periodStart: string;
  periodEnd: string;
  overview: UsageOverview;
  byDiagramType: UsageByDiagramType[];
  dailyUsage: DailyUsage[];
  trend: UsageTrend;
  mostUsedTemplates?: MostUsedTemplate[];
  generatedAt: string;
}

/**
 * Prompt template
 */
export interface Template {
  id: string;
  name: string;
  description: string;
  diagramType: DiagramType;
  prompt: string;
  thumbnail?: string;
  category?: string;
}

/**
 * Diagram type metadata for UI display
 */
export interface DiagramTypeInfo {
  type: DiagramType;
  name: string;
  nameKo: string;
  nameJa: string;
  description: string;
  descriptionKo: string;
  descriptionJa: string;
  icon: string;
}

/**
 * Language metadata for UI display
 */
export interface LanguageInfo {
  code: Language;
  name: string;
  nativeName: string;
}

/**
 * Style metadata for UI display
 */
export interface StyleInfo {
  style: DiagramStyle;
  name: string;
  nameKo: string;
  nameJa: string;
  description: string;
}
