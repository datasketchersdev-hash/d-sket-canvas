/**
 * Export/Import Types
 * Type definitions for canvas export, import, and template functionality
 */

/**
 * Supported export formats
 */
export type ExportFormat = 'json' | 'png' | 'svg' | 'pdf';

/**
 * Supported import formats
 */
export type ImportFormat = 'json' | 'jsoncanvas' | 'excalidraw' | 'drawio';

/**
 * Merge strategies for importing
 */
export type MergeStrategy = 'replace' | 'merge' | 'append';

/**
 * PNG export options
 * Aligned with backend PngOptionsDto
 */
export interface PngExportOptions {
  width: number;
  height: number;
  scale: number;
  transparent: boolean;
  background?: string;
  pixelRatio?: number;
}

/**
 * PDF export options
 * Aligned with backend PdfOptionsDto
 */
export interface PdfExportOptions {
  pageSize: 'a4' | 'a3' | 'letter' | 'legal' | 'tabloid';
  orientation: 'portrait' | 'landscape';
  margins?: number;
  includeTitle?: boolean;
  includeMetadata?: boolean;
  quality?: number;
}

/**
 * SVG export options
 * Aligned with backend SvgOptionsDto
 */
export interface SvgExportOptions {
  includeStyles: boolean;
  minify: boolean;
  embedFonts?: boolean;
  includeBackground?: boolean;
  addViewBox?: boolean;
  /**
   * #981: 다크 테마 SVG 생성 모드
   * true 시 html-to-image 대신 커스텀 SVG 생성기 사용.
   * 노드 타입별 의미론적 컬러 팔레트 + 이중 rect 패턴 + 그리드 배경 적용.
   */
  darkTheme?: boolean;
}

/**
 * JSON export options
 * Aligned with backend JsonOptionsDto
 */
export interface JsonExportOptions {
  includeMetadata: boolean;
  prettyPrint: boolean;
  includeViewport?: boolean;
  includeHistory?: boolean;
  formatVersion?: string;
}

/**
 * Export options based on format
 */
export interface ExportOptions {
  format: ExportFormat;
  png?: PngExportOptions;
  pdf?: PdfExportOptions;
  svg?: SvgExportOptions;
  json?: JsonExportOptions;
}

/**
 * Result of an export operation
 * Aligned with backend ExportResultDto
 */
export interface ExportResult {
  url: string;
  filename: string;
  size: number;
  format?: ExportFormat;
  mimeType?: string;
  expiresAt: string;
  canvasId?: string;
  canvasName?: string;
}

/**
 * Export preview thumbnail
 * Aligned with backend ExportPreviewDto
 */
export interface ExportPreview {
  thumbnailUrl: string;
  width: number;
  height: number;
  size: number;
  generatedAt: string;
}

/**
 * Import options
 */
export interface ImportOptions {
  format?: ImportFormat;
  mergeStrategy: MergeStrategy;
  positionOffset?: { x: number; y: number };
}

/**
 * Import status
 */
export type ImportStatus = 'pending' | 'completed' | 'failed';

/**
 * Result of an import operation
 * Aligned with backend ImportResultDto
 */
export interface ImportResult {
  success: boolean;
  nodesImported: number;
  edgesImported: number;
  warnings?: string[];
  detectedFormat?: ImportFormat;
  canvasId: string;
  importHistoryId?: string;
  importedAt: string;
}

/**
 * Import history item
 * Aligned with backend ImportHistoryItemDto
 */
export interface ImportHistoryItem {
  id: string;
  sourceFormat: ImportFormat;
  originalFilename?: string;
  fileSize?: number;
  status: ImportStatus;
  nodesImported: number;
  edgesImported: number;
  errorMessage?: string;
  createdAt: string;
  importedAt?: string;
}

/**
 * Import history list response
 */
export interface ImportHistoryList {
  items: ImportHistoryItem[];
  total: number;
}

/**
 * Validation result for import data
 */
export interface ImportValidationResult {
  valid: boolean;
  errors: string[];
  preview?: {
    nodeCount: number;
    edgeCount: number;
    nodeTypes: string[];
  };
}

/**
 * Template category
 */
export type TemplateCategory =
  | 'diagram'
  | 'flowchart'
  | 'mindmap'
  | 'architecture'
  | 'wireframe'
  | 'org_chart'
  | 'timeline'
  | 'other'
  // #89: 도메인 카테고리
  | 'business'
  | 'education'
  | 'development'
  | 'design';

/**
 * Canvas template
 */
export interface CanvasTemplate {
  id: string;
  name: string;
  description: string | null;
  category: TemplateCategory | string;
  thumbnailUrl: string | null;
  isPublic: boolean;
  isOfficial: boolean;
  /** Phase 3-B: Pro 전용 템플릿 (isPremium=true → 업그레이드 게이팅) */
  isPremium?: boolean;
  usageCount: number;
  tags: string[];
  createdAt: string;
  updatedAt?: string;
  createdBy?: {
    id: string;
    name: string;
    avatar?: string;
  };
}

/**
 * Data for creating a template
 */
export interface CreateTemplateData {
  name: string;
  description?: string;
  category: TemplateCategory | string;
  tags?: string[];
  isPublic?: boolean;
}

/**
 * Query parameters for fetching templates
 */
export interface TemplateQuery {
  category?: TemplateCategory | string;
  search?: string;
  isOfficial?: boolean;
  isPublic?: boolean;
  tags?: string[];
  page?: number;
  limit?: number;
  /** #89: 정렬 기준 — popular: 사용 횟수 내림차순 / latest: 생성일 내림차순 */
  sortBy?: 'popular' | 'latest';
}

/**
 * Default export options by format
 */
export const defaultExportOptions: Record<ExportFormat, Partial<ExportOptions>> = {
  json: {
    format: 'json',
    json: {
      includeMetadata: true,
      prettyPrint: true,
    },
  },
  png: {
    format: 'png',
    png: {
      width: 1920,
      height: 1080,
      scale: 2,
      transparent: false,
    },
  },
  svg: {
    format: 'svg',
    svg: {
      includeStyles: true,
      minify: false,
      darkTheme: false,
    },
  },
  pdf: {
    format: 'pdf',
    pdf: {
      pageSize: 'a4',
      orientation: 'landscape',
      margins: 20,
    },
  },
};

/**
 * Human-readable labels for export formats
 */
export const exportFormatLabels: Record<ExportFormat, { en: string; ko: string; ja: string }> = {
  json: { en: 'JSON', ko: 'JSON', ja: 'JSON' },
  png: { en: 'PNG Image', ko: 'PNG 이미지', ja: 'PNG画像' },
  svg: { en: 'SVG Vector', ko: 'SVG 벡터', ja: 'SVGベクター' },
  pdf: { en: 'PDF Document', ko: 'PDF 문서', ja: 'PDF文書' },
};

/**
 * Human-readable labels for import formats
 */
export const importFormatLabels: Record<ImportFormat, { en: string; ko: string; ja: string }> = {
  json: { en: 'D-Sket JSON', ko: 'D-Sket JSON', ja: 'D-Sket JSON' },
  jsoncanvas: { en: 'JSON Canvas', ko: 'JSON Canvas', ja: 'JSON Canvas' },
  excalidraw: { en: 'Excalidraw', ko: 'Excalidraw', ja: 'Excalidraw' },
  drawio: { en: 'Draw.io / diagrams.net', ko: 'Draw.io / diagrams.net', ja: 'Draw.io / diagrams.net' },
};

/**
 * Human-readable labels for merge strategies
 */
export const mergeStrategyLabels: Record<MergeStrategy, { en: string; ko: string; ja: string; description: { en: string; ko: string; ja: string } }> = {
  replace: {
    en: 'Replace',
    ko: '교체',
    ja: '置換',
    description: {
      en: 'Replace all existing content with imported data',
      ko: '기존 콘텐츠를 가져온 데이터로 교체합니다',
      ja: '既存のコンテンツをインポートしたデータで置換します',
    },
  },
  merge: {
    en: 'Merge',
    ko: '병합',
    ja: 'マージ',
    description: {
      en: 'Combine with existing content, updating matching items',
      ko: '기존 콘텐츠와 병합하고, 일치하는 항목을 업데이트합니다',
      ja: '既存のコンテンツと結合し、一致するアイテムを更新します',
    },
  },
  append: {
    en: 'Append',
    ko: '추가',
    ja: '追加',
    description: {
      en: 'Add imported content alongside existing content',
      ko: '기존 콘텐츠 옆에 가져온 콘텐츠를 추가합니다',
      ja: '既存のコンテンツの横にインポートしたコンテンツを追加します',
    },
  },
};
