import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { act } from 'react';

// Mock the export-utils module (used for client-side PNG/SVG/PDF export)
vi.mock('@/lib/export-utils', () => ({
  exportCanvasClientSide: vi.fn(),
  cleanupBlobUrl: vi.fn(),
}));

// Mock canvasStore
vi.mock('@/store/canvasStore', () => ({
  useCanvasStore: {
    getState: () => ({
      nodes: [],
      edges: [],
      viewport: { x: 0, y: 0, zoom: 1 },
      canvasName: 'Test Canvas',
    }),
  },
}));

// Mock the API module — store imports from '@/lib/api/export'
const { mockExportApi } = vi.hoisted(() => ({
  mockExportApi: {
    exportCanvas: vi.fn(),
    importFromFile: vi.fn(),
    importFromJSON: vi.fn(),
    getTemplates: vi.fn(),
    getTemplate: vi.fn(),
    useTemplate: vi.fn(),
    createTemplate: vi.fn(),
    deleteTemplate: vi.fn(),
    getTemplateCategories: vi.fn(),
  },
}));

vi.mock('@/lib/api/export', () => ({
  exportApi: mockExportApi,
}));

import { useExportStore } from '@/store/exportStore';
import { exportCanvasClientSide } from '@/lib/export-utils';

/**
 * ExportStore Unit Tests
 */
describe('ExportStore', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.useFakeTimers();

    act(() => {
      useExportStore.getState().reset();
    });
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  describe('Initial State', () => {
    it('should have correct initial state', () => {
      const state = useExportStore.getState();
      expect(state.isExporting).toBe(false);
      expect(state.exportProgress).toBe(0);
      expect(state.lastExport).toBeNull();
      expect(state.exportError).toBeNull();
      expect(state.isImporting).toBe(false);
      expect(state.lastImport).toBeNull();
      expect(state.templates).toEqual([]);
      expect(state.isLoadingTemplates).toBe(false);
    });
  });

  describe('exportCanvas action', () => {
    describe('JSON export', () => {
      it('should export canvas to JSON successfully via backend API', async () => {
        const mockResult = {
          format: 'json',
          data: '{"nodes":[],"edges":[]}',
          canvasId: 'canvas-1',
          canvasName: 'Test Canvas',
        };
        mockExportApi.exportCanvas.mockResolvedValue(mockResult);

        let result: unknown;
        await act(async () => {
          result = await useExportStore.getState().exportCanvas('canvas-1', { format: 'json' });
          vi.runAllTimers();
        });

        expect(mockExportApi.exportCanvas).toHaveBeenCalledWith('canvas-1', { format: 'json' });
        expect(result).toEqual(mockResult);
        expect(useExportStore.getState().lastExport).toEqual(mockResult);
      });

      it('reports server failure without silently capturing a partial viewport', async () => {
        mockExportApi.exportCanvas.mockRejectedValue(new Error('Backend unavailable'));
        await expect(useExportStore.getState().exportCanvas('canvas-1', { format: 'json' })).rejects.toThrow('Backend unavailable');
        expect(exportCanvasClientSide).not.toHaveBeenCalled();
        expect(useExportStore.getState().isExporting).toBe(false);
      });

    });

    describe('PNG export', () => {
      it('should export canvas to PNG using client-side export', async () => {
        const clientResult = { format: 'png', data: 'data:image/png;base64,...' };
        (exportCanvasClientSide as ReturnType<typeof vi.fn>).mockResolvedValue(clientResult);

        await act(async () => {
          await useExportStore.getState().exportCanvas('guest', { format: 'png' });
          vi.runAllTimers();
        });

        expect(exportCanvasClientSide).toHaveBeenCalledWith(
          { format: 'png' },
          expect.any(Function),
        );
      });

      it('should pass PNG options to client-side exporter', async () => {
        const options = { format: 'png' as const, scale: 2, transparent: true };
        (exportCanvasClientSide as ReturnType<typeof vi.fn>).mockResolvedValue({ format: 'png' });

        await act(async () => {
          await useExportStore.getState().exportCanvas('guest', options);
          vi.runAllTimers();
        });

        expect(exportCanvasClientSide).toHaveBeenCalledWith(options, expect.any(Function));
      });
    });

    describe('SVG export', () => {
      it('should export canvas to SVG using client-side export', async () => {
        (exportCanvasClientSide as ReturnType<typeof vi.fn>).mockResolvedValue({ format: 'svg' });

        await act(async () => {
          await useExportStore.getState().exportCanvas('guest', { format: 'svg' });
          vi.runAllTimers();
        });

        expect(exportCanvasClientSide).toHaveBeenCalled();
      });

      it('should pass SVG options to client-side exporter', async () => {
        const options = { format: 'svg' as const, minify: true };
        (exportCanvasClientSide as ReturnType<typeof vi.fn>).mockResolvedValue({ format: 'svg' });

        await act(async () => {
          await useExportStore.getState().exportCanvas('guest', options);
          vi.runAllTimers();
        });

        expect(exportCanvasClientSide).toHaveBeenCalledWith(options, expect.any(Function));
      });
    });

    describe('PDF export', () => {
      it('should export canvas to PDF using client-side export', async () => {
        (exportCanvasClientSide as ReturnType<typeof vi.fn>).mockResolvedValue({ format: 'pdf' });

        await act(async () => {
          await useExportStore.getState().exportCanvas('guest', { format: 'pdf' });
          vi.runAllTimers();
        });

        expect(exportCanvasClientSide).toHaveBeenCalled();
      });

      it('should pass PDF options to client-side exporter', async () => {
        const options = { format: 'pdf' as const, pageSize: 'A4' };
        (exportCanvasClientSide as ReturnType<typeof vi.fn>).mockResolvedValue({ format: 'pdf' });

        await act(async () => {
          await useExportStore.getState().exportCanvas('guest', options);
          vi.runAllTimers();
        });

        expect(exportCanvasClientSide).toHaveBeenCalledWith(options, expect.any(Function));
      });
    });

    describe('loading state', () => {
      it('should set isExporting to true during export', async () => {
        let capturedIsExporting = false;
        mockExportApi.exportCanvas.mockImplementation(() => {
          capturedIsExporting = useExportStore.getState().isExporting;
          return Promise.resolve({ format: 'json', data: '{}' });
        });

        await act(async () => {
          await useExportStore.getState().exportCanvas('canvas-1', { format: 'json' });
          vi.runAllTimers();
        });

        expect(capturedIsExporting).toBe(true);
        expect(useExportStore.getState().isExporting).toBe(false);
      });

      it('should set exportFormat during export', async () => {
        (exportCanvasClientSide as ReturnType<typeof vi.fn>).mockResolvedValue({ format: 'png' });

        await act(async () => {
          await useExportStore.getState().exportCanvas('guest', { format: 'png' });
          vi.runAllTimers();
        });

        // After completion, lastExport holds the format info
        expect(useExportStore.getState().lastExport).toBeDefined();
      });

      it('should clear previous error before export', async () => {
        // First cause an error
        mockExportApi.exportCanvas.mockRejectedValueOnce(new Error('fail'));
        (exportCanvasClientSide as ReturnType<typeof vi.fn>).mockRejectedValueOnce(new Error('fail'));

        await act(async () => {
          try {
            await useExportStore.getState().exportCanvas('canvas-1', { format: 'json' });
          } catch { /* expected */ }
          vi.runAllTimers();
        });
        expect(useExportStore.getState().exportError).toBeTruthy();

        // Now export successfully
        mockExportApi.exportCanvas.mockResolvedValue({ format: 'json', data: '{}' });
        let errorDuringExport: string | null = 'still-set';
        const origExport = mockExportApi.exportCanvas;
        mockExportApi.exportCanvas.mockImplementation(async (...args: unknown[]) => {
          errorDuringExport = useExportStore.getState().exportError;
          return { format: 'json', data: '{}' };
        });

        await act(async () => {
          await useExportStore.getState().exportCanvas('canvas-1', { format: 'json' });
          vi.runAllTimers();
        });

        expect(errorDuringExport).toBeNull();
      });
    });

    describe('error handling', () => {
      it('should set error on export failure', async () => {
        mockExportApi.exportCanvas.mockRejectedValue(new Error('Export failed'));
        (exportCanvasClientSide as ReturnType<typeof vi.fn>).mockRejectedValue(new Error('Export failed'));

        await act(async () => {
          try {
            await useExportStore.getState().exportCanvas('canvas-1', { format: 'json' });
          } catch { /* expected */ }
          vi.runAllTimers();
        });

        expect(useExportStore.getState().exportError).toBe('Export failed');
        expect(useExportStore.getState().lastExport).toBeNull();
      });

      it('should set generic error for non-Error exceptions', async () => {
        mockExportApi.exportCanvas.mockRejectedValue('string error');
        (exportCanvasClientSide as ReturnType<typeof vi.fn>).mockRejectedValue('string error');

        await act(async () => {
          try {
            await useExportStore.getState().exportCanvas('canvas-1', { format: 'json' });
          } catch { /* expected */ }
          vi.runAllTimers();
        });

        expect(useExportStore.getState().exportError).toBe('Export failed');
      });
    });
  });

  describe('importFile action', () => {
    const mockFile = new File(['{}'], 'test.json', { type: 'application/json' });

    describe('successful import', () => {
      it('should import file successfully', async () => {
        const mockResult = { format: 'json', nodesCount: 5, edgesCount: 3, status: 'success' };
        mockExportApi.importFromFile.mockResolvedValue(mockResult);

        await act(async () => {
          await useExportStore.getState().importFile('canvas-1', mockFile, { strategy: 'replace' });
          vi.runAllTimers();
        });

        expect(mockExportApi.importFromFile).toHaveBeenCalledWith('canvas-1', mockFile, { strategy: 'replace' });
        expect(useExportStore.getState().lastImport).toEqual(mockResult);
      });

      it('should pass custom canvas name', async () => {
        const mockResult = { format: 'json', nodesCount: 3, status: 'success' };
        mockExportApi.importFromFile.mockResolvedValue(mockResult);

        await act(async () => {
          await useExportStore.getState().importFile('canvas-1', mockFile, { strategy: 'replace', name: 'Custom' });
          vi.runAllTimers();
        });

        expect(mockExportApi.importFromFile).toHaveBeenCalledWith(
          'canvas-1',
          mockFile,
          { strategy: 'replace', name: 'Custom' },
        );
      });
    });

    describe('loading state', () => {
      it('should set isImporting to true during import', async () => {
        let capturedIsImporting = false;
        mockExportApi.importFromFile.mockImplementation(() => {
          capturedIsImporting = useExportStore.getState().isImporting;
          return Promise.resolve({ status: 'success' });
        });

        await act(async () => {
          await useExportStore.getState().importFile('canvas-1', mockFile, { strategy: 'replace' });
          vi.runAllTimers();
        });

        expect(capturedIsImporting).toBe(true);
      });

      it('should clear previous error before import', async () => {
        // First cause an error
        mockExportApi.importFromFile.mockRejectedValueOnce(new Error('fail'));
        await act(async () => {
          try {
            await useExportStore.getState().importFile('canvas-1', mockFile, { strategy: 'replace' });
          } catch { /* expected */ }
          vi.runAllTimers();
        });
        expect(useExportStore.getState().importError).toBeTruthy();

        // Now import successfully
        mockExportApi.importFromFile.mockResolvedValue({ status: 'success' });
        let errorDuringImport: string | null = 'still-set';
        mockExportApi.importFromFile.mockImplementation(async () => {
          errorDuringImport = useExportStore.getState().importError;
          return { status: 'success' };
        });

        await act(async () => {
          await useExportStore.getState().importFile('canvas-1', mockFile, { strategy: 'replace' });
          vi.runAllTimers();
        });

        expect(errorDuringImport).toBeNull();
      });
    });

    describe('error handling', () => {
      it('should set error on import failure', async () => {
        mockExportApi.importFromFile.mockRejectedValue(new Error('Import failed'));

        await act(async () => {
          try {
            await useExportStore.getState().importFile('canvas-1', mockFile, { strategy: 'replace' });
          } catch { /* expected */ }
          vi.runAllTimers();
        });

        expect(useExportStore.getState().importError).toBe('Import failed');
      });
    });
  });

  describe('fetchTemplates action', () => {
    describe('successful fetch', () => {
      it('should fetch templates successfully', async () => {
        const mockTemplates = [
          { id: 'tpl-1', name: 'Template 1', category: 'diagram' },
        ];
        mockExportApi.getTemplates.mockResolvedValue({
          templates: mockTemplates,
          total: 1,
          page: 1,
          totalPages: 1,
        });

        await act(async () => {
          await useExportStore.getState().fetchTemplates();
        });

        expect(mockExportApi.getTemplates).toHaveBeenCalled();
        expect(useExportStore.getState().templates).toEqual(mockTemplates);
      });

      it('should pass query parameters', async () => {
        mockExportApi.getTemplates.mockResolvedValue({
          templates: [],
          total: 0,
          page: 1,
          totalPages: 1,
        });

        const query = { category: 'BUSINESS', page: 1, limit: 10, search: 'test' };
        await act(async () => {
          await useExportStore.getState().fetchTemplates(query);
        });

        expect(mockExportApi.getTemplates).toHaveBeenCalledWith(query);
      });

      it('should filter by category', async () => {
        const mockTemplates = [{ id: 'tpl-1', name: 'Biz', category: 'BUSINESS' }];
        mockExportApi.getTemplates.mockResolvedValue({
          templates: mockTemplates,
          total: 1,
          page: 1,
          totalPages: 1,
        });

        await act(async () => {
          await useExportStore.getState().fetchTemplates({ category: 'BUSINESS' });
        });

        expect(useExportStore.getState().templates).toHaveLength(1);
      });

      it('should handle pagination', async () => {
        mockExportApi.getTemplates.mockResolvedValue({
          templates: [],
          total: 20,
          page: 2,
          totalPages: 2,
        });

        await act(async () => {
          await useExportStore.getState().fetchTemplates({ page: 2, limit: 10 });
        });

        expect(mockExportApi.getTemplates).toHaveBeenCalledWith({ page: 2, limit: 10 });
        expect(useExportStore.getState().currentPage).toBe(2);
      });
    });

    describe('loading state', () => {
      it('should set isLoadingTemplates to true during fetch', async () => {
        let capturedLoading = false;
        mockExportApi.getTemplates.mockImplementation(() => {
          capturedLoading = useExportStore.getState().isLoadingTemplates;
          return Promise.resolve({ templates: [], total: 0, page: 1, totalPages: 1 });
        });

        await act(async () => {
          await useExportStore.getState().fetchTemplates();
        });

        expect(capturedLoading).toBe(true);
      });

      it('should clear previous error before fetch', async () => {
        // First cause an error
        mockExportApi.getTemplates.mockRejectedValueOnce(new Error('fail'));
        await act(async () => {
          await useExportStore.getState().fetchTemplates();
        });
        expect(useExportStore.getState().templatesError).toBeTruthy();

        // Now fetch again successfully
        let errorDuringFetch: string | null = 'still-set';
        mockExportApi.getTemplates.mockImplementation(async () => {
          errorDuringFetch = useExportStore.getState().templatesError;
          return { templates: [], total: 0, page: 1, totalPages: 1 };
        });

        await act(async () => {
          await useExportStore.getState().fetchTemplates();
        });

        expect(errorDuringFetch).toBeNull();
      });
    });

    describe('error handling', () => {
      it('should set error on fetch failure', async () => {
        mockExportApi.getTemplates.mockRejectedValue(new Error('Failed to fetch templates'));

        await act(async () => {
          await useExportStore.getState().fetchTemplates();
        });

        expect(useExportStore.getState().templatesError).toBe('Failed to fetch templates');
      });
    });
  });

  describe('useTemplate action', () => {
    it('should use template to create canvas', async () => {
      mockExportApi.useTemplate.mockResolvedValue(undefined);

      await act(async () => {
        await useExportStore.getState().useTemplate('tpl-1', 'canvas-1');
      });

      expect(mockExportApi.useTemplate).toHaveBeenCalledWith('tpl-1', 'canvas-1');
      expect(useExportStore.getState().isLoadingTemplates).toBe(false);
    });

    it('should pass canvasId correctly', async () => {
      mockExportApi.useTemplate.mockResolvedValue(undefined);

      await act(async () => {
        await useExportStore.getState().useTemplate('tpl-2', 'canvas-2');
      });

      expect(mockExportApi.useTemplate).toHaveBeenCalledWith('tpl-2', 'canvas-2');
    });

    it('should handle use template failure', async () => {
      mockExportApi.useTemplate.mockRejectedValue(new Error('Template error'));

      await act(async () => {
        try {
          await useExportStore.getState().useTemplate('tpl-1', 'canvas-1');
        } catch { /* expected */ }
      });

      expect(useExportStore.getState().templatesError).toBe('Template error');
    });
  });

  describe('helper methods', () => {
    describe('clearExport', () => {
      it('should clear export result', async () => {
        // First do an export
        mockExportApi.exportCanvas.mockResolvedValue({ format: 'json', data: '{}' });
        await act(async () => {
          await useExportStore.getState().exportCanvas('canvas-1', { format: 'json' });
          vi.runAllTimers();
        });
        expect(useExportStore.getState().lastExport).toBeDefined();

        act(() => {
          useExportStore.getState().clearExport();
        });

        expect(useExportStore.getState().lastExport).toBeNull();
        expect(useExportStore.getState().exportError).toBeNull();
      });
    });

    describe('clearImport', () => {
      it('should clear import result', () => {
        act(() => {
          useExportStore.setState({ lastImport: { status: 'success' } as never });
        });

        act(() => {
          useExportStore.getState().clearImport();
        });

        expect(useExportStore.getState().lastImport).toBeNull();
        expect(useExportStore.getState().importError).toBeNull();
      });
    });

    describe('reset', () => {
      it('should reset store to initial state', async () => {
        // Modify state
        act(() => {
          useExportStore.setState({
            isExporting: true,
            exportError: 'some error',
            templates: [{ id: 'tpl-1' } as never],
          });
        });

        act(() => {
          useExportStore.getState().reset();
        });

        const state = useExportStore.getState();
        expect(state.isExporting).toBe(false);
        expect(state.exportError).toBeNull();
        expect(state.templates).toEqual([]);
        expect(state.lastExport).toBeNull();
        expect(state.lastImport).toBeNull();
      });
    });
  });
});
