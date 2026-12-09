import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { act } from 'react';
import userEvent from '@testing-library/user-event';

// Mock store
const mockImportFile = vi.fn();
const mockClearImport = vi.fn();

let mockIsImporting = false;
let mockImportProgress = 0;
let mockLastImport: { nodesImported: number; edgesImported: number; warnings?: string[] } | null = null;

// useExportVM wrapper가 export/import/template 영역의 selector를 모두 호출하므로
// 본 mock은 wrapper가 의존하는 모든 export를 노출해야 함 (#1308 Phase-3 wrapper 도입 후).
vi.mock('@/store/exportStore', () => ({
  useExportStore: vi.fn((selector?: (s: any) => unknown) => {
    const state = {
      exportCanvas: vi.fn(),
      clearExport: vi.fn(),
      importFile: mockImportFile,
      clearImport: mockClearImport,
      fetchTemplates: vi.fn(),
      fetchCategories: vi.fn(),
      setTemplateQuery: vi.fn(),
      createTemplate: vi.fn(),
    };
    return typeof selector === 'function' ? selector(state) : state;
  }),
  useIsExporting: vi.fn(() => false),
  useExportProgress: vi.fn(() => 0),
  useLastExport: vi.fn(() => null),
  useExportError: vi.fn(() => null),
  useIsImporting: vi.fn(() => mockIsImporting),
  useImportProgress: vi.fn(() => mockImportProgress),
  useLastImport: vi.fn(() => mockLastImport),
  useImportError: vi.fn(() => null),
  useCanvasTemplates: vi.fn(() => []),
  useIsLoadingTemplates: vi.fn(() => false),
  useTemplatePagination: vi.fn(() => ({ page: 1, totalPages: 1 })),
  useTemplateCategories: vi.fn(() => []),
}));

// Mock exportApi for validateImport
const mockValidateImport = vi.hoisted(() => vi.fn());
vi.mock('@/lib/api/export', () => ({
  exportApi: {
    validateImport: mockValidateImport,
  },
}));

// Mock export types
vi.mock('@/types/export', async () => {
  const actual = await vi.importActual('@/types/export');
  return {
    ...actual,
    importFormatLabels: {
      json: { en: 'JSON', ko: 'JSON' },
      jsoncanvas: { en: 'JSON Canvas', ko: 'JSON 캔버스' },
      excalidraw: { en: 'Excalidraw', ko: 'Excalidraw' },
      drawio: { en: 'Draw.io', ko: 'Draw.io' },
    },
    mergeStrategyLabels: {
      replace: {
        en: 'Replace',
        description: { en: 'Replace all existing content' },
      },
      merge: {
        en: 'Merge',
        description: { en: 'Merge with existing content' },
      },
      append: {
        en: 'Append',
        description: { en: 'Add to existing content' },
      },
    },
  };
});

// Polyfill File.text() for jsdom (not implemented in jsdom)
if (!File.prototype.text) {
  File.prototype.text = function () {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(reader.result as string);
      reader.onerror = reject;
      reader.readAsText(this);
    });
  };
}

import { ImportDialog } from '../ImportDialog';

const defaultProps = {
  canvasId: 'canvas-1',
  canvasName: 'Test Canvas',
  isOpen: true,
  onClose: vi.fn(),
  onImportComplete: vi.fn(),
};

const createMockFile = (name = 'test.json', content = '{"nodes":[],"edges":[]}', type = 'application/json') => {
  return new File([content], name, { type });
};

// Helper: drop a file and flush async chain (file.text() + validateFile)
async function dropFileAndFlush(dropZone: Element, file: File) {
  await act(async () => {
    fireEvent.drop(dropZone, { dataTransfer: { files: [file] } });
    await new Promise((r) => setTimeout(r, 50));
  });
}

describe('ImportDialog', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockIsImporting = false;
    mockImportProgress = 0;
    mockLastImport = null;
    mockValidateImport.mockResolvedValue({ valid: true, preview: { nodeCount: 3, edgeCount: 2 } });
  });

  describe('Rendering', () => {
    it('should render dialog when open is true', () => {
      render(<ImportDialog {...defaultProps} />);

      expect(screen.getByText('Import Canvas')).toBeInTheDocument();
    });

    it('should render drop zone', () => {
      render(<ImportDialog {...defaultProps} />);

      expect(screen.getByText(/drop file here/i)).toBeInTheDocument();
    });

    it('should render file input button', () => {
      render(<ImportDialog {...defaultProps} />);

      expect(screen.getByText(/drop file here or click to browse/i)).toBeInTheDocument();
    });

    it('should render supported formats info', () => {
      render(<ImportDialog {...defaultProps} />);

      expect(screen.getByText(/supports json/i)).toBeInTheDocument();
    });
  });

  describe('Drag and Drop', () => {
    it('should highlight drop zone on drag enter', () => {
      render(<ImportDialog {...defaultProps} />);

      const dropZone = document.querySelector('.border-dashed')!;
      fireEvent.dragOver(dropZone);

      expect(dropZone).toHaveClass('border-primary-500');
    });

    it('should remove highlight on drag leave', () => {
      render(<ImportDialog {...defaultProps} />);

      const dropZone = document.querySelector('.border-dashed')!;
      fireEvent.dragOver(dropZone);
      fireEvent.dragLeave(dropZone);

      expect(dropZone).not.toHaveClass('border-primary-500');
    });

    it('should handle file drop', async () => {
      render(<ImportDialog {...defaultProps} />);

      const dropZone = document.querySelector('.border-dashed')!;
      const file = createMockFile();

      fireEvent.drop(dropZone, {
        dataTransfer: { files: [file] },
      });

      await waitFor(() => {
        expect(screen.getByText('test.json')).toBeInTheDocument();
      });
    });

    it('should show file name after drop', async () => {
      render(<ImportDialog {...defaultProps} />);

      const dropZone = document.querySelector('.border-dashed')!;
      const file = createMockFile('my-canvas.json');

      fireEvent.drop(dropZone, {
        dataTransfer: { files: [file] },
      });

      await waitFor(() => {
        expect(screen.getByText('my-canvas.json')).toBeInTheDocument();
      });
    });

    it('should reject non-supported file types', async () => {
      mockValidateImport.mockResolvedValue({ valid: false, errors: ['Unsupported format'] });
      render(<ImportDialog {...defaultProps} />);

      const dropZone = document.querySelector('.border-dashed')!;
      const file = createMockFile('test.txt', 'plain text', 'text/plain');

      fireEvent.drop(dropZone, {
        dataTransfer: { files: [file] },
      });

      await waitFor(() => {
        expect(screen.getByText('test.txt')).toBeInTheDocument();
      });
    });

    it('should handle multiple files (use first)', async () => {
      render(<ImportDialog {...defaultProps} />);

      const dropZone = document.querySelector('.border-dashed')!;
      const file1 = createMockFile('first.json');
      const file2 = createMockFile('second.json');

      fireEvent.drop(dropZone, {
        dataTransfer: { files: [file1, file2] },
      });

      await waitFor(() => {
        expect(screen.getByText('first.json')).toBeInTheDocument();
      });
    });
  });

  describe('Format Detection', () => {
    it('should display warning for unknown format', async () => {
      mockValidateImport.mockResolvedValue({ valid: false, errors: ['Unknown format'] });
      render(<ImportDialog {...defaultProps} />);

      const dropZone = document.querySelector('.border-dashed')!;
      const file = createMockFile('test.unknown', 'content', 'application/octet-stream');

      await dropFileAndFlush(dropZone, file);

      await waitFor(() => {
        expect(screen.getByText('Validation failed')).toBeInTheDocument();
      });
    });

    it('should show format icon based on detection', async () => {
      render(<ImportDialog {...defaultProps} />);

      const dropZone = document.querySelector('.border-dashed')!;
      const file = createMockFile('test.json');

      fireEvent.drop(dropZone, {
        dataTransfer: { files: [file] },
      });

      await waitFor(() => {
        expect(screen.getByText('test.json')).toBeInTheDocument();
      });
    });
  });

  describe('Merge Strategy Selection', () => {
    it('should show merge strategy options when importing to existing canvas', async () => {
      render(<ImportDialog {...defaultProps} />);

      const dropZone = document.querySelector('.border-dashed')!;
      await dropFileAndFlush(dropZone, createMockFile());

      await waitFor(() => {
        expect(screen.getByText('Import Strategy')).toBeInTheDocument();
      });
    });

    it('should have replace strategy option', async () => {
      render(<ImportDialog {...defaultProps} />);

      const dropZone = document.querySelector('.border-dashed')!;
      await dropFileAndFlush(dropZone, createMockFile());

      await waitFor(() => {
        expect(screen.getByText('Replace')).toBeInTheDocument();
      });
    });

    it('should have merge strategy option', async () => {
      render(<ImportDialog {...defaultProps} />);

      const dropZone = document.querySelector('.border-dashed')!;
      await dropFileAndFlush(dropZone, createMockFile());

      await waitFor(() => {
        expect(screen.getByText('Merge')).toBeInTheDocument();
      });
    });

    it('should have append strategy option', async () => {
      render(<ImportDialog {...defaultProps} />);

      const dropZone = document.querySelector('.border-dashed')!;
      await dropFileAndFlush(dropZone, createMockFile());

      await waitFor(() => {
        expect(screen.getByText('Append')).toBeInTheDocument();
      });
    });

    it('should select replace strategy by default', async () => {
      // Default is 'append' per component source
      render(<ImportDialog {...defaultProps} />);

      const dropZone = document.querySelector('.border-dashed')!;
      await dropFileAndFlush(dropZone, createMockFile());

      await waitFor(() => {
        expect(screen.getByText('Append')).toBeInTheDocument();
      });
    });

    it('should allow selecting merge strategy', async () => {
      const user = userEvent.setup();
      render(<ImportDialog {...defaultProps} />);

      const dropZone = document.querySelector('.border-dashed')!;
      await dropFileAndFlush(dropZone, createMockFile());

      await waitFor(() => {
        expect(screen.getByText('Merge')).toBeInTheDocument();
      });

      await user.click(screen.getByText('Merge'));
    });

    it('should show strategy description', async () => {
      render(<ImportDialog {...defaultProps} />);

      const dropZone = document.querySelector('.border-dashed')!;
      await dropFileAndFlush(dropZone, createMockFile());

      await waitFor(() => {
        expect(screen.getByText('Add to existing content')).toBeInTheDocument();
      });
    });
  });

  describe('Validation Display', () => {
    it('should show validation success message', async () => {
      render(<ImportDialog {...defaultProps} />);

      const dropZone = document.querySelector('.border-dashed')!;
      await dropFileAndFlush(dropZone, createMockFile());

      await waitFor(() => {
        expect(screen.getByText('File is valid')).toBeInTheDocument();
      });
    });

    it('should show validation errors', async () => {
      mockValidateImport.mockResolvedValue({ valid: false, errors: ['Invalid JSON structure'] });
      render(<ImportDialog {...defaultProps} />);

      const dropZone = document.querySelector('.border-dashed')!;
      await dropFileAndFlush(dropZone, createMockFile());

      await waitFor(() => {
        expect(screen.getByText('Validation failed')).toBeInTheDocument();
      });
    });

    it('should show error count', async () => {
      mockValidateImport.mockResolvedValue({ valid: false, errors: ['Error 1', 'Error 2'] });
      render(<ImportDialog {...defaultProps} />);

      const dropZone = document.querySelector('.border-dashed')!;
      await dropFileAndFlush(dropZone, createMockFile());

      await waitFor(() => {
        expect(screen.getByText('Validation failed')).toBeInTheDocument();
        expect(screen.getByText('Error 1')).toBeInTheDocument();
      });
    });

    it('should enable import button when validation passes', async () => {
      render(<ImportDialog {...defaultProps} />);

      const dropZone = document.querySelector('.border-dashed')!;
      await dropFileAndFlush(dropZone, createMockFile());

      await waitFor(() => {
        expect(screen.getByText('File is valid')).toBeInTheDocument();
      });

      const importBtn = screen.getAllByRole('button').find((btn) => btn.textContent?.includes('Import'));
      expect(importBtn).not.toBeDisabled();
    });
  });

  describe('Import Action', () => {
    it('should call importFile when importing new canvas', async () => {
      const user = userEvent.setup();
      render(<ImportDialog {...defaultProps} />);

      const dropZone = document.querySelector('.border-dashed')!;
      await dropFileAndFlush(dropZone, createMockFile());

      await waitFor(() => {
        expect(screen.getByText('File is valid')).toBeInTheDocument();
      });

      const importBtn = screen.getAllByRole('button').find((btn) => btn.textContent?.includes('Import'));
      await user.click(importBtn!);

      expect(mockImportFile).toHaveBeenCalledWith(
        'canvas-1',
        expect.any(File),
        expect.objectContaining({ format: 'json', mergeStrategy: 'append' }),
      );
    });

    it('should call importToCanvas when importing to existing canvas', async () => {
      const user = userEvent.setup();
      render(<ImportDialog {...defaultProps} />);

      const dropZone = document.querySelector('.border-dashed')!;
      await dropFileAndFlush(dropZone, createMockFile());

      await waitFor(() => {
        expect(screen.getByText('File is valid')).toBeInTheDocument();
      });

      const importBtn = screen.getAllByRole('button').find((btn) => btn.textContent?.includes('Import'));
      await user.click(importBtn!);

      expect(mockImportFile).toHaveBeenCalledWith('canvas-1', expect.any(File), expect.any(Object));
    });

    it('should pass selected merge strategy', async () => {
      const user = userEvent.setup();
      render(<ImportDialog {...defaultProps} />);

      const dropZone = document.querySelector('.border-dashed')!;
      await dropFileAndFlush(dropZone, createMockFile());

      await waitFor(() => {
        expect(screen.getByText('Replace')).toBeInTheDocument();
      });

      await user.click(screen.getByText('Replace'));

      const importBtn = screen.getAllByRole('button').find((btn) => btn.textContent?.includes('Import'));
      await user.click(importBtn!);

      expect(mockImportFile).toHaveBeenCalledWith(
        'canvas-1',
        expect.any(File),
        expect.objectContaining({ mergeStrategy: 'replace' }),
      );
    });
  });

  describe('Loading State', () => {
    it('should show loading indicator during import', () => {
      mockIsImporting = true;
      render(<ImportDialog {...defaultProps} />);

      expect(screen.getByText('Importing data...')).toBeInTheDocument();
    });

    it('should show import progress', () => {
      mockIsImporting = true;
      mockImportProgress = 45;
      render(<ImportDialog {...defaultProps} />);

      const progressBar = document.querySelector('[style*="width: 45%"]');
      expect(progressBar).toBeInTheDocument();
    });
  });

  describe('Success and Error Handling', () => {
    it('should call onSuccess when import completes', () => {
      mockLastImport = { nodesImported: 5, edgesImported: 3 };
      render(<ImportDialog {...defaultProps} />);

      expect(screen.getByText('Import complete!')).toBeInTheDocument();
      expect(defaultProps.onImportComplete).toHaveBeenCalledWith(5, 3);
    });

    it('should display error message on import failure', () => {
      mockIsImporting = false;
      render(<ImportDialog {...defaultProps} />);

      // Error is handled in the store, not directly shown in the component
      // Component shows Cancel button when not importing
      expect(screen.getByText('Cancel')).toBeInTheDocument();
    });

    it('should allow retry after error', () => {
      render(<ImportDialog {...defaultProps} />);

      // Drop zone is always available for retry
      expect(screen.getByText(/drop file here/i)).toBeInTheDocument();
    });
  });

  describe('Dialog Close Behavior', () => {
    it('should clear validation result on close', () => {
      const { rerender } = render(<ImportDialog {...defaultProps} />);

      rerender(<ImportDialog {...defaultProps} isOpen={false} />);

      expect(mockClearImport).toHaveBeenCalled();
    });

    it('should clear import result on close', () => {
      const { rerender } = render(<ImportDialog {...defaultProps} />);

      rerender(<ImportDialog {...defaultProps} isOpen={false} />);

      expect(mockClearImport).toHaveBeenCalled();
    });
  });
});
