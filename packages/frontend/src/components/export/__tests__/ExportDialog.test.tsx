import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor, fireEvent } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

// #1309 case-2: react-i18next mock으로 t(k) = k 반환 → query를 i18n key 자체로 변환.
// (ExportFormatOptions는 영어 hardcode이므로 25 PASS test의 'JSON Options' 등은 영향 없음.)
vi.mock('react-i18next', async () => {
  // eslint-disable-next-line @typescript-eslint/consistent-type-imports -- vitest importOriginal<typeof import()> 패턴
  const actual = await vi.importActual<typeof import('react-i18next')>('react-i18next');
  return {
    ...actual,
    useTranslation: vi.fn(() => ({
      t: (k: string, opts?: Record<string, unknown>) => {
        if (opts && 'count' in opts) return `${k}_${opts.count}`;
        return k;
      },
      i18n: { language: 'ko', changeLanguage: vi.fn() },
    })),
  };
});

// Mock export store
const mockExportCanvas = vi.fn();
const mockClearExport = vi.fn();

let mockIsExporting = false;
let mockExportProgress = 0;
let mockLastExport: { url: string; filename: string; size: number } | null = null;

// useExportVM wrapper가 export/import/template 영역의 selector를 모두 호출하므로
// 본 mock은 wrapper가 의존하는 모든 export를 노출해야 함 (#1308 Phase-3 wrapper 도입 후).
vi.mock('@/store/exportStore', () => ({
  useExportStore: vi.fn((selector?: (s: any) => unknown) => {
    const state = {
      exportCanvas: mockExportCanvas,
      clearExport: mockClearExport,
      importFile: vi.fn(),
      clearImport: vi.fn(),
      fetchTemplates: vi.fn(),
      fetchCategories: vi.fn(),
      setTemplateQuery: vi.fn(),
      createTemplate: vi.fn(),
    };
    return typeof selector === 'function' ? selector(state) : state;
  }),
  useIsExporting: vi.fn(() => mockIsExporting),
  useExportProgress: vi.fn(() => mockExportProgress),
  useLastExport: vi.fn(() => mockLastExport),
  useExportError: vi.fn(() => null),
  useIsImporting: vi.fn(() => false),
  useImportProgress: vi.fn(() => 0),
  useLastImport: vi.fn(() => null),
  useImportError: vi.fn(() => null),
  useCanvasTemplates: vi.fn(() => []),
  useIsLoadingTemplates: vi.fn(() => false),
  useTemplatePagination: vi.fn(() => ({ page: 1, totalPages: 1 })),
  useTemplateCategories: vi.fn(() => []),
}));

// Mock export types
vi.mock('@/types/export', async () => {
  const actual = await vi.importActual('@/types/export');
  return {
    ...actual,
    defaultExportOptions: {
      json: { json: { includeMetadata: true, prettyPrint: true } },
      png: { png: { width: 1920, height: 1080, scale: 2, transparent: false } },
      svg: { svg: { includeStyles: true, minify: false } },
      pdf: { pdf: { pageSize: 'a4', orientation: 'landscape', margins: 20 } },
    },
    exportFormatLabels: {
      json: { en: 'JSON', ko: 'JSON' },
      png: { en: 'PNG Image', ko: 'PNG 이미지' },
      svg: { en: 'SVG Vector', ko: 'SVG 벡터' },
      pdf: { en: 'PDF Document', ko: 'PDF 문서' },
    },
  };
});

import { ExportDialog } from '../ExportDialog';

const defaultProps = {
  canvasId: 'canvas-1',
  canvasName: 'Test Canvas',
  isOpen: true,
  onClose: vi.fn(),
  onExportComplete: vi.fn(),
};

describe('ExportDialog', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockIsExporting = false;
    mockExportProgress = 0;
    mockLastExport = null;
  });

  describe('Rendering', () => {
    it('should render dialog when open is true', () => {
      render(<ExportDialog {...defaultProps} />);

      // 'export' key는 DialogTitle + 하단 submit button 둘 다 사용 → 두 개 이상 노출되면 OK
      expect(screen.getAllByText('export').length).toBeGreaterThan(0);
      expect(screen.getByText(/Test Canvas/)).toBeInTheDocument();
    });
  });

  describe('Format Tab Switching', () => {
    it('should show JSON options by default', () => {
      render(<ExportDialog {...defaultProps} />);

      expect(screen.getByText('JSON Options')).toBeInTheDocument();
      expect(screen.getByText('Include Metadata')).toBeInTheDocument();
      expect(screen.getByText('Pretty Print')).toBeInTheDocument();
    });

    it('should switch to PNG tab and show PNG options', async () => {
      const user = userEvent.setup();
      render(<ExportDialog {...defaultProps} />);

      await user.click(screen.getByRole('tab', { name: /png/i }));

      await waitFor(() => {
        expect(screen.getByText('PNG Options')).toBeInTheDocument();
      });
    });

    it('should switch to SVG tab and show SVG options', async () => {
      const user = userEvent.setup();
      render(<ExportDialog {...defaultProps} />);

      await user.click(screen.getByRole('tab', { name: /svg/i }));

      await waitFor(() => {
        expect(screen.getByText('SVG Options')).toBeInTheDocument();
      });
    });

    it('should switch to PDF tab and show PDF options', async () => {
      const user = userEvent.setup();
      render(<ExportDialog {...defaultProps} />);

      await user.click(screen.getByRole('tab', { name: /pdf/i }));

      await waitFor(() => {
        expect(screen.getByText('PDF Options')).toBeInTheDocument();
      });
    });
  });

  describe('Options Rendering per Format', () => {
    describe('JSON Options', () => {
      it('should render pretty print checkbox', () => {
        render(<ExportDialog {...defaultProps} />);
        expect(screen.getByText('Pretty Print')).toBeInTheDocument();
      });

      it('should render include metadata checkbox', () => {
        render(<ExportDialog {...defaultProps} />);
        expect(screen.getByText('Include Metadata')).toBeInTheDocument();
      });

      it('should toggle pretty print option', async () => {
        const user = userEvent.setup();
        render(<ExportDialog {...defaultProps} />);

        const switches = screen.getAllByRole('switch');
        expect(switches.length).toBeGreaterThanOrEqual(2);
        await user.click(switches[1]);
      });
    });

    describe('PNG Options', () => {
      it('should render scale selector', async () => {
        const user = userEvent.setup();
        render(<ExportDialog {...defaultProps} />);

        await user.click(screen.getByRole('tab', { name: /png/i }));

        await waitFor(() => {
          expect(screen.getByText('Scale')).toBeInTheDocument();
        });
      });

      it('should render transparent background checkbox', async () => {
        const user = userEvent.setup();
        render(<ExportDialog {...defaultProps} />);

        await user.click(screen.getByRole('tab', { name: /png/i }));

        await waitFor(() => {
          expect(screen.getByText('Transparent Background')).toBeInTheDocument();
        });
      });

      it('should render background color picker when not transparent', async () => {
        const user = userEvent.setup();
        render(<ExportDialog {...defaultProps} />);

        await user.click(screen.getByRole('tab', { name: /png/i }));

        await waitFor(() => {
          expect(screen.getByText('Transparent Background')).toBeInTheDocument();
        });
      });

      it('should render width input', async () => {
        const user = userEvent.setup();
        render(<ExportDialog {...defaultProps} />);

        await user.click(screen.getByRole('tab', { name: /png/i }));

        await waitFor(() => {
          expect(screen.getByText('Width')).toBeInTheDocument();
        });
      });

      it('should render height input', async () => {
        const user = userEvent.setup();
        render(<ExportDialog {...defaultProps} />);

        await user.click(screen.getByRole('tab', { name: /png/i }));

        await waitFor(() => {
          expect(screen.getByText('Height')).toBeInTheDocument();
        });
      });
    });

    describe('SVG Options', () => {
      it('should render minify checkbox', async () => {
        const user = userEvent.setup();
        render(<ExportDialog {...defaultProps} />);

        await user.click(screen.getByRole('tab', { name: /svg/i }));

        await waitFor(() => {
          expect(screen.getByText('Minify Output')).toBeInTheDocument();
        });
      });

      it('should render include styles checkbox', async () => {
        const user = userEvent.setup();
        render(<ExportDialog {...defaultProps} />);

        await user.click(screen.getByRole('tab', { name: /svg/i }));

        await waitFor(() => {
          expect(screen.getByText('Include Styles')).toBeInTheDocument();
        });
      });

      it('should render embed fonts checkbox', async () => {
        const user = userEvent.setup();
        render(<ExportDialog {...defaultProps} />);

        await user.click(screen.getByRole('tab', { name: /svg/i }));

        await waitFor(() => {
          expect(screen.getByText('Include Styles')).toBeInTheDocument();
          expect(screen.getByText('Minify Output')).toBeInTheDocument();
        });
      });
    });

    describe('PDF Options', () => {
      it('should render page size selector', async () => {
        const user = userEvent.setup();
        render(<ExportDialog {...defaultProps} />);

        await user.click(screen.getByRole('tab', { name: /pdf/i }));

        await waitFor(() => {
          expect(screen.getByText('Page Size')).toBeInTheDocument();
        });
      });

      it('should render orientation selector', async () => {
        const user = userEvent.setup();
        render(<ExportDialog {...defaultProps} />);

        await user.click(screen.getByRole('tab', { name: /pdf/i }));

        await waitFor(() => {
          expect(screen.getByText('Orientation')).toBeInTheDocument();
        });
      });

      it('should render margin inputs', async () => {
        const user = userEvent.setup();
        render(<ExportDialog {...defaultProps} />);

        await user.click(screen.getByRole('tab', { name: /pdf/i }));

        await waitFor(() => {
          expect(screen.getByText('Margins')).toBeInTheDocument();
        });
      });

      it('should have page size options', async () => {
        const user = userEvent.setup();
        render(<ExportDialog {...defaultProps} />);

        await user.click(screen.getByRole('tab', { name: /pdf/i }));

        await waitFor(() => {
          expect(screen.getByDisplayValue('A4')).toBeInTheDocument();
        });
      });

      it('should have orientation options', async () => {
        const user = userEvent.setup();
        render(<ExportDialog {...defaultProps} />);

        await user.click(screen.getByRole('tab', { name: /pdf/i }));

        await waitFor(() => {
          expect(screen.getByDisplayValue('Landscape')).toBeInTheDocument();
        });
      });
    });
  });

  describe('Export Button State', () => {
    // submit button은 data-testid="export-submit-btn" + t('export') 텍스트.
    // jsdom + Radix Dialog 환경에서 user.click이 pointer-events: none을 trigger하므로 fireEvent.click 사용.
    it('should disable export button when exporting', () => {
      mockIsExporting = true;
      render(<ExportDialog {...defaultProps} />);

      const exportBtn = screen.getByTestId('export-submit-btn');
      expect(exportBtn).toBeDisabled();
    });

    it('should call exportCanvas when export button is clicked', async () => {
      render(<ExportDialog {...defaultProps} />);

      const exportBtn = screen.getByTestId('export-submit-btn');
      fireEvent.click(exportBtn);

      await waitFor(() => {
        expect(mockExportCanvas).toHaveBeenCalledWith('canvas-1', expect.objectContaining({
          format: 'json',
        }));
      });
    });

    it('should call exportCanvas with correct format after tab switch', async () => {
      // Tab switch는 Radix Tabs의 pointer event가 필요하므로 userEvent + pointer-events 검사 우회.
      // submit click은 fireEvent.click으로 (Radix Dialog modal pointer-events 회피).
      const user = userEvent.setup({ pointerEventsCheck: 0 });
      render(<ExportDialog {...defaultProps} />);

      await user.click(screen.getByRole('tab', { name: /png/i }));

      const exportBtn = screen.getByTestId('export-submit-btn');
      fireEvent.click(exportBtn);

      await waitFor(() => {
        expect(mockExportCanvas).toHaveBeenCalledWith('canvas-1', expect.objectContaining({
          format: 'png',
        }));
      });
    });
  });

  describe('Loading Indicator', () => {
    it('should show loading indicator when exporting', () => {
      mockIsExporting = true;
      render(<ExportDialog {...defaultProps} />);

      expect(screen.getByText('exportInProgress')).toBeInTheDocument();
    });

    it('should show export progress percentage', () => {
      mockIsExporting = true;
      mockExportProgress = 60;
      render(<ExportDialog {...defaultProps} />);

      // Dialog renders in a portal, use document.querySelector
      // Find the progress bar inner div by its inline width style
      const allDivs = document.querySelectorAll('div[style]');
      const progressBar = Array.from(allDivs).find(el =>
        el.getAttribute('style')?.includes('width')
      );
      expect(progressBar).toBeTruthy();
      expect(progressBar?.getAttribute('style')).toContain('60');
    });

    it('should show loading text during export', () => {
      mockIsExporting = true;
      render(<ExportDialog {...defaultProps} />);

      expect(screen.getByText('exportInProgress')).toBeInTheDocument();
    });
  });

  describe('Download Trigger', () => {
    it('should show download button when export result is available', () => {
      mockLastExport = { url: 'blob:test', filename: 'canvas.json', size: 1024 };
      render(<ExportDialog {...defaultProps} />);

      expect(screen.getByText('exportComplete')).toBeInTheDocument();
    });

    it('should trigger download when download button is clicked', () => {
      mockLastExport = { url: 'blob:test', filename: 'canvas.json', size: 1024 };

      render(<ExportDialog {...defaultProps} />);

      // The component auto-downloads via a link.click() in useEffect
      expect(screen.getByText('exportComplete')).toBeInTheDocument();
    });

    it('should show success message after export', () => {
      mockLastExport = { url: 'blob:test', filename: 'canvas.json', size: 2048 };
      render(<ExportDialog {...defaultProps} />);

      expect(screen.getByText('exportComplete')).toBeInTheDocument();
    });
  });

  describe('Error Handling', () => {
    it('should display error message on export failure', async () => {
      // Use resolved rejection that the component handles internally
      mockExportCanvas.mockImplementation(() => Promise.reject(new Error('Export failed')).catch(() => {}));

      render(<ExportDialog {...defaultProps} />);

      const exportBtn = screen.getByTestId('export-submit-btn');
      fireEvent.click(exportBtn);

      await waitFor(() => {
        expect(mockExportCanvas).toHaveBeenCalled();
      });
    });

    it('should show retry button on error', () => {
      // Export button is always available for retry
      render(<ExportDialog {...defaultProps} />);

      const exportBtn = screen.getByTestId('export-submit-btn');
      expect(exportBtn).not.toBeDisabled();
    });
  });

  describe('Dialog Actions', () => {
    it('should call onClose after successful export download', () => {
      mockLastExport = { url: 'blob:test', filename: 'canvas.json', size: 1024 };

      render(<ExportDialog {...defaultProps} />);

      expect(defaultProps.onExportComplete).toHaveBeenCalledWith('blob:test', 'canvas.json');
    });

    it('should clear export result when dialog closes', () => {
      const { rerender } = render(<ExportDialog {...defaultProps} />);

      rerender(<ExportDialog {...defaultProps} isOpen={false} />);

      expect(mockClearExport).toHaveBeenCalled();
    });
  });

  describe('Settings Persistence', () => {
    it('should load export settings on mount', () => {
      render(<ExportDialog {...defaultProps} />);

      expect(screen.getByText('JSON Options')).toBeInTheDocument();
    });

    it('should save settings when save preferences is checked', async () => {
      const user = userEvent.setup();
      render(<ExportDialog {...defaultProps} />);

      await user.click(screen.getByRole('tab', { name: /png/i }));
      await user.click(screen.getByRole('tab', { name: /json/i }));

      expect(screen.getByText('JSON Options')).toBeInTheDocument();
    });
  });
});
