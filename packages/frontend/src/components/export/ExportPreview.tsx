/**
 * ExportPreview
 * 내보내기 진행 상태 및 완료 결과 미리보기 영역
 */

import { memo } from 'react';
import { Loader2, Check } from 'lucide-react';

export interface ExportProgressProps {
  progress: number;
}

export const ExportProgress = memo(function ExportProgress({ progress }: ExportProgressProps) {
  return (
    <div className="mt-4 rounded-lg border border-[var(--color-border)] p-4">
      <div className="flex items-center gap-3 mb-2">
        <Loader2 className="h-5 w-5 text-primary-500 animate-spin" />
        <span className="text-sm text-[var(--color-text-primary)]">Exporting canvas...</span>
      </div>
      <div className="h-2 bg-[var(--color-hover)] rounded-full overflow-hidden">
        <div
          className="h-full bg-primary-500 transition-all duration-300"
          style={{ width: `${progress}%` }}
        />
      </div>
    </div>
  );
});

export interface ExportSuccessProps {
  filename: string;
  size: number;
}

export const ExportSuccess = memo(function ExportSuccess({
  filename,
  size,
}: ExportSuccessProps) {
  return (
    <div className="mt-4 rounded-lg border border-success-200 bg-success-50 dark:border-success-800 dark:bg-success-950 p-4">
      <div className="flex items-center gap-3">
        <Check className="h-5 w-5 text-success-500" />
        <div>
          <p className="text-sm font-medium text-success-700 dark:text-success-300">
            Export complete!
          </p>
          <p className="text-xs text-success-600 dark:text-success-400">
            {filename} ({(size / 1024).toFixed(1)} KB)
          </p>
        </div>
      </div>
    </div>
  );
});

// ──────────────────────────────────────────────────────────────────────────────
// 통합 미리보기 영역
// ──────────────────────────────────────────────────────────────────────────────

export interface ExportPreviewProps {
  isExporting: boolean;
  exportProgress: number;
  lastExport: { url: string; filename: string; size: number } | null;
}

export const ExportPreview = memo(function ExportPreview({
  isExporting,
  exportProgress,
  lastExport,
}: ExportPreviewProps) {
  if (isExporting) {
    return <ExportProgress progress={exportProgress} />;
  }
  if (lastExport) {
    return <ExportSuccess filename={lastExport.filename} size={lastExport.size} />;
  }
  return null;
});
