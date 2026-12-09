/**
 * exportStore 슬라이스 공통 타입
 */

import type {
  ExportOptions,
  ExportResult,
  ImportOptions,
  ImportResult,
  CanvasTemplate,
  TemplateQuery,
  CreateTemplateData,
} from '@/types/export';

// ---------------------------------------------------------------------------
// State
// ---------------------------------------------------------------------------

export interface ExportState {
  isExporting: boolean;
  exportProgress: number;
  lastExport: ExportResult | null;
  exportError: string | null;
}

export interface ImportState {
  isImporting: boolean;
  importProgress: number;
  lastImport: ImportResult | null;
  importError: string | null;
}

export interface TemplateState {
  templates: CanvasTemplate[];
  isLoadingTemplates: boolean;
  templatesError: string | null;
  selectedTemplate: CanvasTemplate | null;
  templateCategories: string[];
  templateQuery: TemplateQuery;
  totalTemplates: number;
  currentPage: number;
  totalPages: number;
}

// ---------------------------------------------------------------------------
// Actions
// ---------------------------------------------------------------------------

export interface ExportActions {
  exportCanvas: (canvasId: string, options: ExportOptions) => Promise<ExportResult>;
  clearExport: () => void;
  setExportProgress: (progress: number) => void;
}

export interface ImportActions {
  importFile: (canvasId: string, file: File, options: ImportOptions) => Promise<ImportResult>;
  importJSON: (canvasId: string, data: unknown, options: ImportOptions) => Promise<ImportResult>;
  clearImport: () => void;
  setImportProgress: (progress: number) => void;
}

export interface TemplateActions {
  fetchTemplates: (query?: TemplateQuery) => Promise<void>;
  fetchTemplate: (templateId: string) => Promise<CanvasTemplate>;
  useTemplate: (templateId: string, canvasId: string) => Promise<void>;
  createTemplate: (canvasId: string, data: CreateTemplateData) => Promise<CanvasTemplate>;
  deleteTemplate: (templateId: string) => Promise<void>;
  setSelectedTemplate: (template: CanvasTemplate | null) => void;
  fetchCategories: () => Promise<void>;
  setTemplateQuery: (query: Partial<TemplateQuery>) => void;
  clearTemplates: () => void;
}

// ---------------------------------------------------------------------------
// Combined store type
// ---------------------------------------------------------------------------

export type FullExportState = ExportState & ImportState & TemplateState;
export type FullExportActions = ExportActions & ImportActions & TemplateActions & { reset: () => void };
export type ExportStore = FullExportState & FullExportActions;

// ---------------------------------------------------------------------------
// Slice creator signature (devtools 3rd arg)
// ---------------------------------------------------------------------------

export type SliceSet = {
  (
    partial: ExportStore | Partial<ExportStore> | ((state: ExportStore) => ExportStore | Partial<ExportStore>),
    replace?: boolean,
    action?: string,
  ): void;
};
export type SliceGet = () => ExportStore;
