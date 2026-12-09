/**
 * Export/Import/Template Store — 슬라이스 조합
 *
 * 도메인별 슬라이스:
 *   - exportSlice:   캔버스 내보내기
 *   - importSlice:   캔버스 가져오기
 *   - templateSlice: 캔버스 템플릿 CRUD
 */

import { create } from 'zustand';
import { devtools } from 'zustand/middleware';

import { cleanupBlobUrl } from '@/lib/export-utils';

import {
  createExportSlice,
  createImportSlice,
  createTemplateSlice,
  type ExportStore,
  type FullExportState,
} from './export';

// ---------------------------------------------------------------------------
// Initial state
// ---------------------------------------------------------------------------

const initialState: FullExportState = {
  // Export
  isExporting: false,
  exportProgress: 0,
  lastExport: null,
  exportError: null,
  // Import
  isImporting: false,
  importProgress: 0,
  lastImport: null,
  importError: null,
  // Templates
  templates: [],
  isLoadingTemplates: false,
  templatesError: null,
  selectedTemplate: null,
  templateCategories: [],
  templateQuery: { page: 1, limit: 12 },
  totalTemplates: 0,
  currentPage: 1,
  totalPages: 1,
};

// ---------------------------------------------------------------------------
// Store
// ---------------------------------------------------------------------------

export const useExportStore = create<ExportStore>()(
  devtools(
    (set, get) => ({
      ...initialState,
      ...createExportSlice(set, get),
      ...createImportSlice(set, get),
      ...createTemplateSlice(set, get),

      reset: () => {
        const prevExport = get().lastExport;
        if (prevExport?.url) cleanupBlobUrl(prevExport.url);
        set(initialState, false, 'reset');
      },
    }),
    { name: 'export-store' },
  ),
);

// ---------------------------------------------------------------------------
// Selector hooks
// ---------------------------------------------------------------------------

// Export
export const useIsExporting = () => useExportStore((state) => state.isExporting);
export const useExportProgress = () => useExportStore((state) => state.exportProgress);
export const useLastExport = () => useExportStore((state) => state.lastExport);
export const useExportError = () => useExportStore((state) => state.exportError);

// Import
export const useIsImporting = () => useExportStore((state) => state.isImporting);
export const useImportProgress = () => useExportStore((state) => state.importProgress);
export const useLastImport = () => useExportStore((state) => state.lastImport);
export const useImportError = () => useExportStore((state) => state.importError);

// Templates
export const useCanvasTemplates = () => useExportStore((state) => state.templates);
export const useIsLoadingTemplates = () => useExportStore((state) => state.isLoadingTemplates);
export const useTemplatesError = () => useExportStore((state) => state.templatesError);
export const useSelectedTemplate = () => useExportStore((state) => state.selectedTemplate);
export const useTemplateCategories = () => useExportStore((state) => state.templateCategories);
export const useTemplateQuery = () => useExportStore((state) => state.templateQuery);
export const useTemplatePagination = () =>
  useExportStore((state) => ({
    total: state.totalTemplates,
    page: state.currentPage,
    totalPages: state.totalPages,
  }));

export default useExportStore;
