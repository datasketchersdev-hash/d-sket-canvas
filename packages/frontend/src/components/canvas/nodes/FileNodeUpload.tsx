/* eslint-disable react-refresh/only-export-components -- 비-component export 포함; file 분리는 GitLab #1311 Phase-B5 */
/**
 * FileNodeUpload
 * 드래그&드롭 업로드 영역 + 진행률 표시 View 컴포넌트
 *
 * 로직(useResolvedFileUrl, useFileUpload)은 useFileNodeUpload.ts로 이동.
 */

import { Loader2, Upload } from 'lucide-react';
import { useTranslation } from 'react-i18next';

// Re-export hooks from ViewModel for backwards compatibility
export { useResolvedFileUrl, useFileUpload } from '@/hooks/mvvm/useFileNodeUpload';
export type { UseFileUploadOptions, UseFileUploadReturn } from '@/hooks/mvvm/useFileNodeUpload';

// ──────────────────────────────────────────────────────────────────────────────
// 업로드 오버레이 컴포넌트
// ──────────────────────────────────────────────────────────────────────────────

export interface UploadOverlayProps {
  uploadProgress: number;
}

export function UploadOverlay({ uploadProgress }: UploadOverlayProps) {
  return (
    <div className="absolute inset-0 z-10 flex flex-col items-center justify-center gap-2 bg-black/60">
      <Loader2 className="h-6 w-6 animate-spin text-white" />
      <span className="text-xs text-white">{uploadProgress}%</span>
      <div className="h-1 w-3/4 overflow-hidden rounded-full bg-white/30">
        <div
          className="h-full rounded-full bg-white transition-all duration-200"
          style={{ width: `${uploadProgress}%` }}
        />
      </div>
    </div>
  );
}

// ──────────────────────────────────────────────────────────────────────────────
// 빈 상태(업로드 유도) 컴포넌트
// ──────────────────────────────────────────────────────────────────────────────

export function EmptyUploadArea() {
  const { t } = useTranslation('canvas');
  return (
    <div className="flex h-full w-full flex-col items-center justify-center gap-3 p-4 text-[var(--color-text-secondary)] border-2 border-dashed border-[var(--color-border)] rounded-md m-1.5">
      <Upload className="h-10 w-10 opacity-40" />
      <span className="text-center text-xs opacity-60 leading-relaxed whitespace-pre-line">
        {t('nodes.fileUploadHint')}
      </span>
    </div>
  );
}

