import { SnapNodeResizer } from '../SnapNodeResizer';
import { memo } from 'react';
import { type NodeProps } from '@xyflow/react';
// lucide-react brand icons (Youtube)는 v1.0에서 제거 예정 (https://github.com/lucide-icons/lucide/issues/670).
// 브랜드 식별이 필요 → v1.0 시점에 simpleicons.org SVG로 마이그레이션 (별도 이슈).
import { Youtube, Play, ExternalLink } from 'lucide-react';

import type { CanvasNode } from '@/types';
import { cn } from '@/lib/utils';
import { BaseNodeHandles } from './BaseNodeHandles';
import { useEmbedNode } from '@/hooks/mvvm/useEmbedNode';

/**
 * Embed node component for canvas
 * Displays YouTube videos as embedded iframes
 */
function EmbedNode({ id, data, selected }: NodeProps<CanvasNode>) {
  const {
    t,
    isEditing,
    url,
    setUrl,
    showEmbed,
    borderClass,
    videoId,
    embedUrl,
    thumbnailUrl,
    handleDoubleClick,
    handleDoubleTap,
    handleBlur,
    handleKeyDown,
    handlePlayClick,
    handleOpenExternal,
  } = useEmbedNode({ id, data });

  return (
    <>
      {/* Resizer - only visible when selected */}
      <SnapNodeResizer
        minWidth={320}
        minHeight={180}
        isVisible={selected}
        lineClassName="!border-primary-500"
        handleClassName="!h-3 !w-3 !rounded !border-2 !border-primary-500 !bg-white dark:!bg-gray-700"
      />

      <div
        className={cn(
          'group min-h-[180px] min-w-[320px] h-full w-full rounded-lg border-2 bg-black overflow-hidden transition-all duration-200',
          borderClass,
          selected && 'ring-2 ring-primary-500 ring-offset-2 ring-offset-[var(--color-background)]',
          data.locked && 'cursor-not-allowed opacity-70'
        )}
        role="article"
        tabIndex={0}
        aria-current={selected ? "true" : undefined}
        aria-label={`YouTube embed: ${videoId || 'no video'}`}
        onDoubleClick={handleDoubleClick}
        onTouchEnd={handleDoubleTap}
      >
        {/* Connection handles - each position has both source and target for bidirectional edges */}
        <BaseNodeHandles />

        {/* Content */}
        {isEditing ? (
          <div className="flex h-full w-full flex-col items-center justify-center gap-3 bg-[var(--color-surface)] p-4">
            {/* eslint-disable-next-line deprecation/deprecation -- lucide v1.0 시점에 simpleicons SVG로 교체 */}
            <Youtube className="h-8 w-8 text-red-500" />
            <input
              type="url"
              value={url}
              onChange={(e) => setUrl(e.target.value)}
              onBlur={handleBlur}
              onKeyDown={handleKeyDown}
              className="nodrag nowheel w-full rounded border border-[var(--color-border)] bg-[var(--color-surface)] px-3 py-2 text-sm text-[var(--color-text-primary)] outline-none focus:border-[var(--color-border-strong)]"
              placeholder={t('nodes.enterYouTubeUrl')}
              autoFocus
            />
            <span className="text-xs text-[var(--color-text-tertiary)]">
              {t('nodes.pasteYouTubeUrlHint')}
            </span>
          </div>
        ) : videoId ? (
          showEmbed && embedUrl ? (
            <iframe
              src={embedUrl}
              className="h-full w-full"
              allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
              allowFullScreen
              title={t('nodes.youtubeVideoTitle')}
            />
          ) : (
            <div className="relative h-full w-full">
              {/* Thumbnail */}
              <img
                src={thumbnailUrl!}
                alt={t('nodes.videoThumbnail')}
                loading="lazy"
                className="h-full w-full object-cover"
              />
              {/* Play overlay */}
              <div className="absolute inset-0 flex items-center justify-center bg-black/30 transition-opacity group-hover:bg-black/50">
                <button
                  onClick={handlePlayClick}
                  className="flex h-16 w-16 items-center justify-center rounded-full bg-red-600 text-white shadow-lg transition-transform hover:scale-110"
                  aria-label={t('nodes.playVideo')}
                >
                  <Play className="h-8 w-8 fill-current" />
                </button>
              </div>
              {/* External link button */}
              <button
                onClick={handleOpenExternal}
                className="absolute right-2 top-2 flex items-center gap-1 rounded bg-black/60 px-2 py-1 text-xs text-white opacity-0 transition-opacity hover:bg-black/80 group-hover:opacity-100"
                  aria-label={t('nodes.openVideoInNewTab')}
              >
                <ExternalLink className="h-3 w-3" />
                {t('nodes.openVideo')}
              </button>
            </div>
          )
        ) : (
          <div className="flex h-full w-full flex-col items-center justify-center gap-2 bg-[var(--color-surface-elevated)]">
            {/* eslint-disable-next-line deprecation/deprecation -- lucide v1.0 시점에 simpleicons SVG로 교체 */}
            <Youtube className="h-12 w-12 text-[var(--color-text-tertiary)]" />
            <span className="text-sm text-[var(--color-text-tertiary)]">
              {t('nodes.doubleClickToAddYouTube')}
            </span>
          </div>
        )}

        {/* Lock indicator */}
        {data.locked && data.lockedBy && (
          <div className="absolute -top-6 left-0 rounded bg-warning-500 px-2 py-0.5 text-xs text-white">
            {t('nodes.lockedBy', { userName: data.lockedBy.userName })}
          </div>
        )}
      </div>
    </>
  );
}

export default memo(EmbedNode);
