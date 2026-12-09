import { SnapNodeResizer } from '../SnapNodeResizer';
import { memo } from 'react';
import { type NodeProps } from '@xyflow/react';
import { Download, ExternalLink } from 'lucide-react';

import type { CanvasNode } from '@/types';
import { cn } from '@/lib/utils';
import { BaseNodeHandles } from './BaseNodeHandles';
import { FilePreviewArea } from './FileNodePreview';
import { UploadOverlay, EmptyUploadArea } from './FileNodeUpload';
import { useFileNode } from '@/hooks/mvvm/useFileNode';

// ──────────────────────────────────────────────────────────────────────────────
// FileNode — thin orchestrator
// ──────────────────────────────────────────────────────────────────────────────

/**
 * File node component for canvas.
 * Displays files with extension-aware preview.
 * Upload logic → useFileUpload (FileNodeUpload)
 * Preview rendering → FilePreviewArea (FileNodePreview)
 * File type utils → FileNodeUtils
 */
function FileNode({ id, data, selected }: NodeProps<CanvasNode>) {
  const {
    t,
    imageErrored,
    isUploading,
    uploadProgress,
    fileInputRef,
    handleFileChange,
    filename,
    ext,
    category,
    fileSizeLabel,
    colorClass,
    resolvedFileUrl,
    handleImageError,
    handleDownload,
    handleOpenFile,
    handleDoubleClick,
    handleTouchEnd,
    hasFileUrl,
    InfoIcon,
  } = useFileNode({ id, data });

  return (
    <>
      {/* Resizer — selected 상태에서만 표시 */}
      <SnapNodeResizer
        minWidth={120}
        minHeight={80}
        isVisible={selected}
        lineClassName="!border-primary-500"
        handleClassName="!h-3 !w-3 !rounded !border-2 !border-primary-500 !bg-white"
      />

      {/* Hidden file input */}
      <input
        ref={fileInputRef as React.RefObject<HTMLInputElement>}
        type="file"
        className="hidden"
        onChange={handleFileChange}
        aria-hidden="true"
        tabIndex={-1}
      />

      <div
        className={cn(
          'group min-h-[80px] min-w-[120px] h-full w-full rounded-lg border-2 overflow-hidden transition-all duration-200 flex flex-col',
          colorClass,
          selected && 'ring-2 ring-primary-500 ring-offset-2 ring-offset-[var(--color-background)]',
          data.locked && 'cursor-not-allowed opacity-70',
          !data.file && !isUploading && 'cursor-pointer'
        )}
        role="article"
        aria-label={`File node: ${filename}`}
        tabIndex={0}
        aria-current={selected ? 'true' : undefined}
        onDoubleClick={handleDoubleClick}
        onTouchEnd={handleTouchEnd}
      >
        {/* Connection handles */}
        <BaseNodeHandles />

        {/* 업로드 진행 오버레이 */}
        {isUploading && <UploadOverlay uploadProgress={uploadProgress} />}

        {/* ── 파일 있음: 미리보기(70%) + 정보 영역(30%) ── */}
        {hasFileUrl ? (
          <>
            {/* 미리보기 영역 — 70% */}
            <div className="relative flex-[7] min-h-0 overflow-hidden bg-[var(--color-surface-elevated)]">
              <FilePreviewArea
                fileUrl={resolvedFileUrl ?? ''}
                filename={filename}
                ext={ext}
                category={category}
                onImageError={handleImageError}
                imageErrored={imageErrored}
              />

              {/* 호버 시 액션 버튼 오버레이 (비디오/오디오는 controls가 있으므로 제외) */}
              {category !== 'video' && category !== 'audio' && (
                <div className="absolute inset-0 flex items-center justify-center gap-2 bg-black/50 opacity-0 transition-opacity group-hover:opacity-100 [.react-flow__node.selected_&]:!opacity-100">
                  <button
                    className="rounded-full bg-white/90 dark:bg-gray-800/90 p-2 hover:bg-white dark:hover:bg-gray-700"
                    title="Download"
                    onClick={handleDownload}
                  >
                    <Download className="h-4 w-4 text-gray-700 dark:text-gray-200" />
                  </button>
                  <button
                    className="rounded-full bg-white/90 dark:bg-gray-800/90 p-2 hover:bg-white dark:hover:bg-gray-700"
                    title="Open in new tab"
                    onClick={handleOpenFile}
                  >
                    <ExternalLink className="h-4 w-4 text-gray-700 dark:text-gray-200" />
                  </button>
                </div>
              )}
            </div>

            {/* 파일 정보 영역 — 30% */}
            <div className="flex-[3] min-h-0 flex items-center gap-1.5 px-2 py-1 border-t border-[var(--color-border)]">
              <InfoIcon className="h-3.5 w-3.5 shrink-0 text-[var(--color-text-secondary)]" />
              <div className="min-w-0 flex-1">
                <p className="truncate text-[11px] font-medium leading-tight text-[var(--color-text-primary)]">
                  {filename}
                </p>
                {fileSizeLabel && (
                  <p className="text-[10px] leading-tight text-[var(--color-text-secondary)]">
                    {fileSizeLabel}
                  </p>
                )}
              </div>
            </div>
          </>
        ) : (
          /* ── 빈 상태 ── */
          <EmptyUploadArea />
        )}

        {/* 잠금 표시 */}
        {data.locked && data.lockedBy && (
          <div className="absolute -top-6 left-0 rounded bg-warning-500 px-2 py-0.5 text-xs text-white">
            {t('nodes.lockedBy', { userName: data.lockedBy.userName })}
          </div>
        )}
      </div>
    </>
  );
}

export default memo(FileNode);
