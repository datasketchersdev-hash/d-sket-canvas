import {
  useExportStore,
  useIsExporting,
  useExportProgress,
  useLastExport,
  useExportError,
  useIsImporting,
  useImportProgress,
  useLastImport,
  useImportError,
  useCanvasTemplates,
  useIsLoadingTemplates,
  useTemplatePagination,
  useTemplateCategories,
} from '@/store/exportStore';

/**
 * useExportVM — exportStore wrapper (Plan-10 Phase 3 / GitLab #1308 Phase-3).
 *
 * 컴포넌트(View)는 store를 직접 import하지 않고 본 훅을 통해 atomic state + actions에 접근.
 * - ExportDialog: isExporting/exportProgress/lastExport + exportCanvas/clearExport
 * - ImportDialog: isImporting/importProgress/lastImport + importFile/clearImport
 * - TemplateGallery: templates/isLoading/pagination + fetchTemplates/fetchCategories/setTemplateQuery
 * - CreateTemplateDialog: isLoadingTemplates/categories + createTemplate/fetchCategories
 */
export function useExportVM() {
  const isExporting = useIsExporting();
  const exportProgress = useExportProgress();
  const lastExport = useLastExport();
  const exportError = useExportError();
  const isImporting = useIsImporting();
  const importProgress = useImportProgress();
  const lastImport = useLastImport();
  const importError = useImportError();
  const templates = useCanvasTemplates();
  const isLoadingTemplates = useIsLoadingTemplates();
  const templatePagination = useTemplatePagination();
  const templateCategories = useTemplateCategories();

  const exportCanvas = useExportStore((s) => s.exportCanvas);
  const clearExport = useExportStore((s) => s.clearExport);
  const importFile = useExportStore((s) => s.importFile);
  const clearImport = useExportStore((s) => s.clearImport);
  const fetchTemplates = useExportStore((s) => s.fetchTemplates);
  const fetchCategories = useExportStore((s) => s.fetchCategories);
  const setTemplateQuery = useExportStore((s) => s.setTemplateQuery);
  const createTemplate = useExportStore((s) => s.createTemplate);

  return {
    isExporting,
    exportProgress,
    lastExport,
    exportError,
    isImporting,
    importProgress,
    lastImport,
    importError,
    templates,
    isLoadingTemplates,
    templatePagination,
    templateCategories,
    exportCanvas,
    clearExport,
    importFile,
    clearImport,
    fetchTemplates,
    fetchCategories,
    setTemplateQuery,
    createTemplate,
  };
}
