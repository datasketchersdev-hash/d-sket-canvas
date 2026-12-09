/**
 * Export Dialog Component
 * Modal dialog for exporting a canvas to various formats
 */

import { memo, useState, useEffect, useCallback } from 'react';
import { Dialog, DialogContent, DialogTitle, DialogDescription, DialogClose } from '@d-sket/design-system';
import {
  X,
  Download,
  Loader2,
  Check,
} from 'lucide-react';

import { useTranslation } from 'react-i18next';

import { Button } from '@d-sket/design-system';
import { ExportFormatOptions } from './ExportFormatOptions';
import { useExportVM } from '@/hooks/mvvm/useExportVM';
import type {
  ExportFormat,
  ExportOptions,
  PngExportOptions,
  PdfExportOptions,
  SvgExportOptions,
  JsonExportOptions,
} from '@/types/export';
import { defaultExportOptions, exportFormatLabels } from '@/types/export';

export interface ExportDialogProps {
  canvasId: string;
  canvasName: string;
  isOpen: boolean;
  onClose: () => void;
  onExportComplete?: (url: string, filename: string) => void;
}

/**
 * Export Dialog for canvas export
 */
// Default option values as fallbacks
const defaultPngOptions: PngExportOptions = {
  width: 1920,
  height: 1080,
  scale: 2,
  transparent: false,
};

const defaultPdfOptions: PdfExportOptions = {
  pageSize: 'a4',
  orientation: 'landscape',
  margins: 20,
};

const defaultSvgOptions: SvgExportOptions = {
  includeStyles: true,
  minify: false,
};

const defaultJsonOptions: JsonExportOptions = {
  includeMetadata: true,
  prettyPrint: true,
};

export const ExportDialog = memo(function ExportDialog({
  canvasId,
  canvasName,
  isOpen,
  onClose,
  onExportComplete,
}: ExportDialogProps) {
  const [activeFormat, setActiveFormat] = useState<ExportFormat>('json');
  const [pngOptions, setPngOptions] = useState<PngExportOptions>(
    defaultExportOptions.png?.png ?? defaultPngOptions
  );
  const [pdfOptions, setPdfOptions] = useState<PdfExportOptions>(
    defaultExportOptions.pdf?.pdf ?? defaultPdfOptions
  );
  const [svgOptions, setSvgOptions] = useState<SvgExportOptions>(
    defaultExportOptions.svg?.svg ?? defaultSvgOptions
  );
  const [jsonOptions, setJsonOptions] = useState<JsonExportOptions>(
    defaultExportOptions.json?.json ?? defaultJsonOptions
  );

  const { t } = useTranslation('common');
  const { isExporting, exportProgress, lastExport, exportError, exportCanvas, clearExport } = useExportVM();

  // Clear export state when dialog closes
  useEffect(() => {
    if (!isOpen) {
      clearExport();
    }
  }, [isOpen, clearExport]);

  // Handle export completion
  useEffect(() => {
    if (lastExport && !isExporting) {
      onExportComplete?.(lastExport.url, lastExport.filename);
      // Auto-download
      const link = document.createElement('a');
      link.href = lastExport.url;
      link.download = lastExport.filename;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      // Revoke blob URL after download is triggered to prevent memory leak
      if (lastExport.url.startsWith('blob:')) {
        setTimeout(() => URL.revokeObjectURL(lastExport.url), 100);
      }
    }
  }, [lastExport, isExporting, onExportComplete]);

  const buildExportOptions = useCallback((): ExportOptions => {
    const options: ExportOptions = { format: activeFormat };

    switch (activeFormat) {
      case 'png':
        options.png = pngOptions;
        break;
      case 'pdf':
        options.pdf = pdfOptions;
        break;
      case 'svg':
        options.svg = svgOptions;
        break;
      case 'json':
        options.json = jsonOptions;
        break;
    }

    return options;
  }, [activeFormat, pngOptions, pdfOptions, svgOptions, jsonOptions]);

  const handleExport = useCallback(async () => {
    const options = buildExportOptions();
    try { await exportCanvas(canvasId, options); } catch { /* Error is displayed below. */ }
  }, [canvasId, buildExportOptions, exportCanvas]);

  const handleClose = useCallback(() => {
    if (!isExporting) {
      onClose();
    }
  }, [isExporting, onClose]);

  return (
    <Dialog open={isOpen} onOpenChange={(open) => !open && handleClose()}>
        <DialogContent size="md" showCloseButton={false}>
          {/* Header */}
          <div className="flex items-center justify-between border-b border-[var(--glass-border)] px-6 py-4">
            <div className="flex items-center gap-3">
              <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-primary-100 dark:bg-primary-900">
                <Download className="h-5 w-5 text-primary-500" />
              </div>
              <div>
                <DialogTitle className="text-lg font-semibold text-[var(--color-text-primary)]">
                  {t('export')}
                </DialogTitle>
                <DialogDescription className="text-sm text-[var(--color-text-secondary)]">
                  &quot;{canvasName}&quot;
                </DialogDescription>
              </div>
            </div>
            <DialogClose asChild>
              <button
                className="rounded-lg p-2 hover:bg-[var(--color-hover)] transition-colors"
                aria-label="Close"
                disabled={isExporting}
              >
                <X className="h-5 w-5 text-[var(--color-text-tertiary)]" />
              </button>
            </DialogClose>
          </div>

          {/* Content */}
          <div className="flex-1 overflow-y-auto p-6">
            {/* Format Tabs + Per-Format Options */}
            <ExportFormatOptions
              activeFormat={activeFormat}
              onFormatChange={setActiveFormat}
              pngOptions={pngOptions}
              onPngChange={setPngOptions}
              pdfOptions={pdfOptions}
              onPdfChange={setPdfOptions}
              svgOptions={svgOptions}
              onSvgChange={setSvgOptions}
              jsonOptions={jsonOptions}
              onJsonChange={setJsonOptions}
              disabled={isExporting}
            />

            {exportError && <p role="alert" className="mt-4 text-sm text-error-600">{exportError}</p>}

            {/* Export Progress */}
            {isExporting && (
              <div className="mt-4 rounded-lg border border-[var(--color-border)] p-4">
                <div className="flex items-center gap-3 mb-2">
                  <Loader2 className="h-5 w-5 text-primary-500 animate-spin" />
                  <span className="text-sm text-[var(--color-text-primary)]">
                    {t('exportInProgress')}
                  </span>
                </div>
                <div className="h-2 bg-[var(--color-hover)] rounded-full overflow-hidden">
                  <div
                    className="h-full bg-primary-500 transition-all duration-300"
                    style={{ width: `${exportProgress}%` }}
                  />
                </div>
              </div>
            )}

            {/* Export Success */}
            {lastExport && !isExporting && (
              <div className="mt-4 rounded-lg border border-success-200 bg-success-50 dark:border-success-800 dark:bg-success-950 p-4">
                <div className="flex items-center gap-3">
                  <Check className="h-5 w-5 text-success-500" />
                  <div>
                    <p className="text-sm font-medium text-success-700 dark:text-success-300">
                      {t('exportComplete')}
                    </p>
                    <p className="text-xs text-success-600 dark:text-success-400">
                      {lastExport.filename} ({(lastExport.size / 1024).toFixed(1)} KB)
                    </p>
                  </div>
                </div>
              </div>
            )}
          </div>

          {/* Footer */}
          <div className="flex items-center justify-between border-t border-[var(--glass-border)] px-6 py-4">
            <p className="text-sm text-[var(--color-text-tertiary)]">
              {exportFormatLabels[activeFormat].en}
            </p>
            <div className="flex gap-2">
              <Button variant="ghost" onClick={handleClose} disabled={isExporting}>
                {t('cancel')}
              </Button>
              <Button
                variant="primary"
                onClick={handleExport}
                disabled={isExporting}
                isLoading={isExporting}
                data-testid="export-submit-btn"
              >
                <Download className="h-4 w-4 mr-1.5" />
                {t('export')}
              </Button>
            </div>
          </div>
        </DialogContent>
    </Dialog>
  );
});

export default ExportDialog;
