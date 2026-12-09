/**
 * Import Dialog Component
 * Modal dialog for importing canvas data from various formats
 */

import { memo, useState, useCallback, useRef, useEffect } from 'react';
import { Dialog, DialogContent, DialogTitle, DialogDescription, DialogClose } from '@d-sket/design-system';
import {
  X,
  Upload,
  FileUp,
  AlertTriangle,
  CheckCircle,
  Loader2,
  FileJson,
  Info,
  MapPin,
} from 'lucide-react';

import { useTranslation } from 'react-i18next';
import { Button } from '@d-sket/design-system';
import { Label } from '@d-sket/design-system';
import { cn } from '@/lib/utils';
import { useExportVM } from '@/hooks/mvvm/useExportVM';
import { exportApi } from '@/lib/api/export';
import type {
  ImportFormat,
  MergeStrategy,
  ImportOptions,
  ImportValidationResult,
} from '@/types/export';
import { importFormatLabels, mergeStrategyLabels } from '@/types/export';

export interface ImportDialogProps {
  canvasId: string;
  canvasName: string;
  isOpen: boolean;
  onClose: () => void;
  onImportComplete?: (nodesImported: number, edgesImported: number) => void;
  onSelectPosition?: () => void;
  positionOffset?: { x: number; y: number } | null;
}

/**
 * Detect format from file extension
 */
function detectFormat(filename: string): ImportFormat | null {
  const ext = filename.toLowerCase().split('.').pop();
  switch (ext) {
    case 'json':
      return 'json';
    case 'canvas':
      return 'jsoncanvas';
    case 'excalidraw':
      return 'excalidraw';
    case 'drawio':
    case 'xml':
      return 'drawio';
    default:
      return null;
  }
}

/**
 * Import Dialog for canvas import
 */
export const ImportDialog = memo(function ImportDialog({
  canvasId,
  canvasName,
  isOpen,
  onClose,
  onImportComplete,
  onSelectPosition,
  positionOffset,
}: ImportDialogProps) {
  const { t } = useTranslation('canvas');
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [fileContent, setFileContent] = useState<unknown>(null);
  const [detectedFormat, setDetectedFormat] = useState<ImportFormat | null>(null);
  const [selectedFormat, setSelectedFormat] = useState<ImportFormat>('json');
  const [mergeStrategy, setMergeStrategy] = useState<MergeStrategy>('append');
  const [validation, setValidation] = useState<ImportValidationResult | null>(null);
  const [isValidating, setIsValidating] = useState(false);
  const [isDragOver, setIsDragOver] = useState(false);

  const fileInputRef = useRef<HTMLInputElement>(null);
  const completedRef = useRef(false);

  const { isImporting, importProgress, lastImport, importFile, clearImport } = useExportVM();

  // Clear state when dialog closes
  useEffect(() => {
    if (!isOpen) {
      setSelectedFile(null);
      setFileContent(null);
      setDetectedFormat(null);
      setValidation(null);
      clearImport();
      completedRef.current = false; // Reset completion flag
    }
  }, [isOpen, clearImport]);

  // Handle import completion - use completedRef to prevent duplicate calls
  useEffect(() => {
    if (lastImport && !isImporting && !completedRef.current) {
      completedRef.current = true;
      onImportComplete?.(lastImport.nodesImported, lastImport.edgesImported);
    }
  }, [lastImport, isImporting, onImportComplete]);

  // Validate file content
  const validateFile = useCallback(async (content: unknown, format?: ImportFormat) => {
    setIsValidating(true);
    try {
      const result = await exportApi.validateImport(content, format);
      setValidation(result);
    } catch (error) {
      setValidation({
        valid: false,
        errors: [error instanceof Error ? error.message : 'Validation failed'],
      });
    } finally {
      setIsValidating(false);
    }
  }, []);

  // Handle file selection
  const handleFileSelect = useCallback(
    async (file: File) => {
      setSelectedFile(file);
      setValidation(null);

      // Detect format
      const format = detectFormat(file.name);
      setDetectedFormat(format);
      if (format) {
        setSelectedFormat(format);
      }

      // Read file content
      try {
        const text = await file.text();
        let content: unknown;

        if (file.name.endsWith('.json') || file.name.endsWith('.canvas') || file.name.endsWith('.excalidraw')) {
          content = JSON.parse(text);
        } else {
          content = text;
        }

        setFileContent(content);
        await validateFile(content, format || undefined);
      } catch (error) {
        setValidation({
          valid: false,
          errors: ['Failed to read file: ' + (error instanceof Error ? error.message : 'Unknown error')],
        });
      }
    },
    [validateFile]
  );

  // Handle file input change
  const handleFileInputChange = useCallback(
    (event: React.ChangeEvent<HTMLInputElement>) => {
      const file = event.target.files?.[0];
      if (file) {
        handleFileSelect(file);
      }
    },
    [handleFileSelect]
  );

  // Handle drag events
  const handleDragOver = useCallback((event: React.DragEvent) => {
    event.preventDefault();
    setIsDragOver(true);
  }, []);

  const handleDragLeave = useCallback((event: React.DragEvent) => {
    event.preventDefault();
    setIsDragOver(false);
  }, []);

  const handleDrop = useCallback(
    (event: React.DragEvent) => {
      event.preventDefault();
      setIsDragOver(false);

      const file = event.dataTransfer.files[0];
      if (file) {
        handleFileSelect(file);
      }
    },
    [handleFileSelect]
  );

  // Handle import
  const handleImport = useCallback(async () => {
    if (!selectedFile) return;

    const options: ImportOptions = {
      format: selectedFormat,
      mergeStrategy,
      positionOffset: positionOffset ?? undefined,
    };

    await importFile(canvasId, selectedFile, options);
  }, [canvasId, selectedFile, selectedFormat, mergeStrategy, positionOffset, importFile]);

  const handleClose = useCallback(() => {
    if (!isImporting) {
      onClose();
    }
  }, [isImporting, onClose]);

  const canImport = selectedFile && validation?.valid && !isImporting;

  return (
    <Dialog open={isOpen} onOpenChange={(open) => !open && handleClose()}>
        <DialogContent size="md" showCloseButton={false}>
          {/* Header */}
          <div className="flex items-center justify-between border-b border-[var(--color-border)] px-6 py-4">
            <div className="flex items-center gap-3">
              <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-secondary-100 dark:bg-secondary-900">
                <Upload className="h-5 w-5 text-secondary-500" />
              </div>
              <div>
                <DialogTitle className="text-lg font-semibold text-[var(--color-text-primary)]">
                  Import Canvas
                </DialogTitle>
                <DialogDescription className="text-sm text-[var(--color-text-secondary)]">
                  Import data into &quot;{canvasName}&quot;
                </DialogDescription>
              </div>
            </div>
            <DialogClose asChild>
              <button
                className="rounded-lg p-2 hover:bg-[var(--color-hover)] transition-colors"
                aria-label="Close"
                disabled={isImporting}
              >
                <X className="h-5 w-5 text-[var(--color-text-tertiary)]" />
              </button>
            </DialogClose>
          </div>

          {/* Content */}
          <div className="flex-1 overflow-y-auto p-6 space-y-6">
            {/* Drop Zone */}
            <div
              onDragOver={handleDragOver}
              onDragLeave={handleDragLeave}
              onDrop={handleDrop}
              onClick={() => fileInputRef.current?.click()}
              className={cn(
                'relative flex flex-col items-center justify-center rounded-xl border-2 border-dashed p-8 transition-colors cursor-pointer',
                isDragOver
                  ? 'border-primary-500 bg-primary-50 dark:bg-primary-950'
                  : selectedFile
                  ? 'border-success-500 bg-success-50 dark:bg-success-950'
                  : 'border-[var(--color-border)] hover:border-primary-300 hover:bg-[var(--color-hover)]'
              )}
            >
              <input
                ref={fileInputRef}
                type="file"
                accept=".json,.canvas,.excalidraw,.drawio,.xml"
                onChange={handleFileInputChange}
                className="hidden"
                disabled={isImporting}
              />

              {selectedFile ? (
                <>
                  <FileJson className="h-10 w-10 text-success-500 mb-3" />
                  <p className="text-sm font-medium text-[var(--color-text-primary)]">
                    {selectedFile.name}
                  </p>
                  <p className="text-xs text-[var(--color-text-tertiary)] mt-1">
                    {(selectedFile.size / 1024).toFixed(1)} KB
                  </p>
                  <Button
                    variant="ghost"
                    size="sm"
                    className="mt-3"
                    onClick={(e) => {
                      e.stopPropagation();
                      setSelectedFile(null);
                      setFileContent(null);
                      setValidation(null);
                    }}
                    disabled={isImporting}
                  >
                    Choose different file
                  </Button>
                </>
              ) : (
                <>
                  <FileUp className="h-10 w-10 text-[var(--color-text-tertiary)] mb-3" />
                  <p className="text-sm font-medium text-[var(--color-text-primary)]">
                    Drop file here or click to browse
                  </p>
                  <p className="text-xs text-[var(--color-text-tertiary)] mt-1">
                    Supports JSON, JSON Canvas, Excalidraw, Draw.io
                  </p>
                </>
              )}
            </div>

            {/* Validation Result */}
            {isValidating && (
              <div className="flex items-center gap-2 text-sm text-[var(--color-text-secondary)]">
                <Loader2 className="h-4 w-4 animate-spin" />
                Validating file...
              </div>
            )}

            {validation && !isValidating && (
              <div
                className={cn(
                  'rounded-lg border p-4',
                  validation.valid
                    ? 'border-success-200 bg-success-50 dark:border-success-800 dark:bg-success-950'
                    : 'border-error-200 bg-error-50 dark:border-error-800 dark:bg-error-950'
                )}
              >
                <div className="flex items-start gap-3">
                  {validation.valid ? (
                    <CheckCircle className="h-5 w-5 text-success-500 mt-0.5" />
                  ) : (
                    <AlertTriangle className="h-5 w-5 text-error-500 mt-0.5" />
                  )}
                  <div className="flex-1">
                    <p
                      className={cn(
                        'text-sm font-medium',
                        validation.valid
                          ? 'text-success-700 dark:text-success-300'
                          : 'text-error-700 dark:text-error-300'
                      )}
                    >
                      {validation.valid ? 'File is valid' : 'Validation failed'}
                    </p>
                    {validation.valid && validation.preview && (
                      <p className="text-xs text-success-600 dark:text-success-400 mt-1">
                        {validation.preview.nodeCount} nodes, {validation.preview.edgeCount} edges
                      </p>
                    )}
                    {!validation.valid && validation.errors.length > 0 && (
                      <ul className="mt-2 space-y-1">
                        {validation.errors.map((error, index) => (
                          <li
                            key={index}
                            className="text-xs text-error-600 dark:text-error-400"
                          >
                            {error}
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>
                </div>
              </div>
            )}

            {/* Format Override */}
            {selectedFile && (
              <div>
                <Label className="text-sm mb-2 block">Format</Label>
                <div className="flex gap-2 flex-wrap">
                  {(Object.keys(importFormatLabels) as ImportFormat[]).map((format) => (
                    <button
                      key={format}
                      onClick={() => {
                        setSelectedFormat(format);
                        if (fileContent) {
                          validateFile(fileContent, format);
                        }
                      }}
                      disabled={isImporting}
                      className={cn(
                        'px-3 py-2.5 text-sm rounded-lg border transition-all min-h-[44px]',
                        selectedFormat === format
                          ? 'border-[var(--color-button-selected-border)] bg-[var(--color-button-selected)] text-[color:var(--color-button-selected-foreground)]'
                          : 'border-[var(--color-border)] text-[var(--color-text-secondary)] hover:border-[var(--color-button-selected-border)]',
                        format === detectedFormat && selectedFormat !== format && 'ring-1 ring-primary-300'
                      )}
                    >
                      {importFormatLabels[format].en}
                      {format === detectedFormat && (
                        <span className="ml-1 text-xs opacity-60">(detected)</span>
                      )}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {/* Merge Strategy */}
            {selectedFile && (
              <div>
                <Label className="text-sm mb-2 block">Import Strategy</Label>
                <div className="space-y-2">
                  {(Object.keys(mergeStrategyLabels) as MergeStrategy[]).map((strategy) => (
                    <button
                      key={strategy}
                      onClick={() => setMergeStrategy(strategy)}
                      disabled={isImporting}
                      className={cn(
                        'w-full flex items-start gap-3 p-3 rounded-lg border transition-all text-left',
                        mergeStrategy === strategy
                          ? 'border-[var(--color-button-selected-border)] bg-[var(--color-button-selected)]'
                          : 'border-[var(--color-border)] hover:border-[var(--color-button-selected-border)]'
                      )}
                    >
                      <div
                        className={cn(
                          'w-4 h-4 rounded-full border-2 flex items-center justify-center mt-0.5',
                          mergeStrategy === strategy
                            ? 'border-primary-500'
                            : 'border-[var(--color-text-tertiary)]'
                        )}
                      >
                        {mergeStrategy === strategy && (
                          <div className="w-2 h-2 rounded-full bg-primary-500" />
                        )}
                      </div>
                      <div className="flex-1">
                        <p className="text-sm font-medium text-[var(--color-text-primary)]">
                          {mergeStrategyLabels[strategy].en}
                        </p>
                        <p className="text-xs text-[var(--color-text-tertiary)]">
                          {mergeStrategyLabels[strategy].description.en}
                        </p>
                      </div>
                    </button>
                  ))}
                </div>
              </div>
            )}

            {/* Position Selection */}
            {selectedFile && validation?.valid && onSelectPosition && (
              <div>
                <Label className="text-sm mb-2 block">배치 위치</Label>
                <div className="flex items-center gap-2">
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={onSelectPosition}
                    disabled={isImporting}
                  >
                    <MapPin className="h-4 w-4 mr-1.5" />
                    캔버스에서 위치 선택
                  </Button>
                  {positionOffset && (
                    <span className="text-sm text-[var(--color-text-secondary)]">
                      ({positionOffset.x.toFixed(0)}, {positionOffset.y.toFixed(0)})
                    </span>
                  )}
                </div>
                <p className="text-xs text-[var(--color-text-tertiary)] mt-1">
                  위치를 선택하지 않으면 기본 위치에 배치됩니다
                </p>
              </div>
            )}

            {/* Import Progress */}
            {isImporting && (
              <div className="rounded-lg border border-[var(--color-border)] p-4" role="status" aria-live="polite">
                <div className="flex items-center justify-between gap-3 mb-2">
                  <div className="flex items-center gap-3">
                    <Loader2 className="h-5 w-5 text-primary-500 animate-spin" aria-hidden="true" />
                    <span className="text-sm text-[var(--color-text-primary)]">
                      {t('import.importing')}
                    </span>
                  </div>
                  <span className="text-xs font-mono text-[var(--color-text-secondary)]">
                    {importProgress}%
                  </span>
                </div>
                <div
                  className="h-2 bg-[var(--color-hover)] rounded-full overflow-hidden"
                  role="progressbar"
                  aria-label={t('import.progressLabel', 'Import progress')}
                  aria-valuenow={importProgress}
                  aria-valuemin={0}
                  aria-valuemax={100}
                >
                  <div
                    className="h-full bg-primary-500 transition-all duration-300"
                    style={{ width: `${importProgress}%` }}
                  />
                </div>
              </div>
            )}

            {/* Import Success */}
            {lastImport && !isImporting && (
              <div className="rounded-lg border border-success-200 bg-success-50 dark:border-success-800 dark:bg-success-950 p-4">
                <div className="flex items-start gap-3">
                  <CheckCircle className="h-5 w-5 text-success-500 mt-0.5" />
                  <div>
                    <p className="text-sm font-medium text-success-700 dark:text-success-300">
                      Import complete!
                    </p>
                    <p className="text-xs text-success-600 dark:text-success-400 mt-1">
                      Imported {lastImport.nodesImported} nodes and {lastImport.edgesImported} edges
                    </p>
                    {lastImport.warnings && lastImport.warnings.length > 0 && (
                      <div className="mt-2 pt-2 border-t border-success-200 dark:border-success-800">
                        <p className="text-xs font-medium text-success-700 dark:text-success-300 flex items-center gap-1">
                          <Info className="h-3 w-3" />
                          Warnings:
                        </p>
                        <ul className="mt-1 space-y-0.5">
                          {lastImport.warnings?.map((warning, index) => (
                            <li key={index} className="text-xs text-success-600 dark:text-success-400">
                              {warning}
                            </li>
                          ))}
                        </ul>
                      </div>
                    )}
                  </div>
                </div>
              </div>
            )}
          </div>

          {/* Footer */}
          <div className="flex items-center justify-end gap-2 border-t border-[var(--color-border)] px-6 py-4">
            <Button variant="ghost" onClick={handleClose} disabled={isImporting}>
              {lastImport ? 'Close' : 'Cancel'}
            </Button>
            {!lastImport && (
              <Button
                variant="primary"
                onClick={handleImport}
                disabled={!canImport}
                isLoading={isImporting}
              >
                <Upload className="h-4 w-4 mr-1.5" />
                Import
              </Button>
            )}
          </div>
        </DialogContent>
    </Dialog>
  );
});

export default ImportDialog;
