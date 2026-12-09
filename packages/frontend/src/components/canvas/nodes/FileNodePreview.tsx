/**
 * FileNodePreview
 * 파일 타입별 프리뷰 렌더링 컴포넌트 (이미지/비디오/오디오/PDF/텍스트/코드/기타)
 */

import { memo } from 'react';
import { Music, FileCode2, FileText } from 'lucide-react';

import { cn } from '@/lib/utils';
import { type FileCategory, getIconForFile, EXT_ICON_COLORS } from './FileNodeUtils';
import { useFileNodePreview } from '@/hooks/mvvm/useFileNodePreview';

// ──────────────────────────────────────────────────────────────────────────────
// 공통 Props
// ──────────────────────────────────────────────────────────────────────────────

export interface PreviewProps {
  fileUrl: string;
  filename: string;
  ext: string;
  category: FileCategory;
}

// ──────────────────────────────────────────────────────────────────────────────
// 개별 미리보기 컴포넌트
// ──────────────────────────────────────────────────────────────────────────────

/** 이미지 미리보기 */
export const ImagePreview = memo(function ImagePreview({
  fileUrl,
  filename,
  onError,
}: PreviewProps & { onError: () => void }) {
  return (
    <img
      src={fileUrl}
      alt={filename}
      loading="lazy"
      className="w-full h-full object-contain"
      onError={onError}
    />
  );
});

/** PDF 미리보기 */
export const PdfPreview = memo(function PdfPreview({ fileUrl }: PreviewProps) {
  return (
    <iframe
      src={fileUrl}
      className="w-full h-full border-0"
      title="PDF preview"
    />
  );
});

/** 비디오 미리보기 */
export const VideoPreview = memo(function VideoPreview({ fileUrl }: PreviewProps) {
  return (
    // nodrag: React Flow가 controls 영역 드래그를 노드 이동으로 처리하지 않도록
    <video
      src={fileUrl}
      controls
      className="nodrag w-full h-full"
      preload="metadata"
    />
  );
});

/** 오디오 미리보기 */
export const AudioPreview = memo(function AudioPreview({ fileUrl }: PreviewProps) {
  return (
    <div className="flex flex-col items-center justify-center gap-2 w-full h-full px-2">
      <Music className="h-10 w-10 text-[var(--color-text-secondary)] opacity-60" />
      {/* nodrag: audio controls 드래그 방지 */}
      <audio
        src={fileUrl}
        controls
        className="nodrag w-full"
        preload="metadata"
      />
    </div>
  );
});

/** 텍스트/코드 미리보기 */
export const TextPreview = memo(function TextPreview({
  fileUrl,
  category,
}: PreviewProps) {
  const { content } = useFileNodePreview(fileUrl);

  if (content === null) {
    return (
      <div className="flex items-center justify-center w-full h-full">
        {category === 'code' ? (
          <FileCode2 className="h-10 w-10 text-[var(--color-text-secondary)] opacity-50" />
        ) : (
          <FileText className="h-10 w-10 text-[var(--color-text-secondary)] opacity-50" />
        )}
      </div>
    );
  }

  return (
    <div className="relative w-full h-full overflow-hidden">
      <pre className="font-mono text-[10px] leading-tight p-2 whitespace-pre-wrap break-all text-[var(--color-text-primary)] overflow-hidden h-full">
        {content}
      </pre>
      {/* 하단 페이드아웃 */}
      <div className="absolute bottom-0 left-0 right-0 h-8 bg-gradient-to-t from-[var(--color-surface)] to-transparent pointer-events-none" />
    </div>
  );
});

/** 기타 파일 (아이콘 + 확장자 배지) */
export const OtherPreview = memo(function OtherPreview({
  ext,
  category,
}: PreviewProps) {
  const Icon = getIconForFile(ext, category);
  const colors = EXT_ICON_COLORS[ext] ?? {
    bg: 'bg-gray-100 dark:bg-gray-800/50',
    icon: 'text-gray-500 dark:text-gray-400',
  };
  return (
    <div className="relative flex flex-col items-center justify-center gap-2 w-full h-full">
      <div className={cn('flex h-16 w-16 items-center justify-center rounded-2xl', colors.bg)}>
        <Icon className={cn('h-8 w-8', colors.icon)} />
      </div>
      {ext && (
        <span className="absolute bottom-2 right-2 rounded px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-widest bg-[var(--color-surface-elevated)] text-[var(--color-text-secondary)] border border-[var(--color-border)]">
          .{ext}
        </span>
      )}
    </div>
  );
});

// ──────────────────────────────────────────────────────────────────────────────
// 통합 미리보기 영역 컴포넌트
// ──────────────────────────────────────────────────────────────────────────────

export interface FilePreviewAreaProps {
  fileUrl: string;
  filename: string;
  ext: string;
  category: FileCategory;
  onImageError: () => void;
  imageErrored: boolean;
}

export const FilePreviewArea = memo(function FilePreviewArea({
  fileUrl,
  filename,
  ext,
  category,
  onImageError,
  imageErrored,
}: FilePreviewAreaProps) {
  const props: PreviewProps = { fileUrl, filename, ext, category };

  if (category === 'image' && !imageErrored) {
    return <ImagePreview {...props} onError={onImageError} />;
  }
  if (category === 'pdf') {
    return <PdfPreview {...props} />;
  }
  if (category === 'video') {
    return <VideoPreview {...props} />;
  }
  if (category === 'audio') {
    return <AudioPreview {...props} />;
  }
  if (category === 'text' || category === 'code') {
    return <TextPreview {...props} />;
  }
  // image + error, other
  return <OtherPreview {...props} />;
});
