import { SnapNodeResizer } from '../SnapNodeResizer';
import { memo } from 'react';
import { type NodeProps } from '@xyflow/react';
import { Link as LinkIcon, ExternalLink, Globe, Loader2 } from 'lucide-react';
import { useTranslation } from 'react-i18next';

import type { CanvasNode } from '@/types';
import { cn } from '@/lib/utils';
import { useLinkNode } from '@/hooks/mvvm/useLinkNode';
import { BaseNodeHandles } from './BaseNodeHandles';

/**
 * Link node component for canvas
 * Displays URL with optional preview (OG metadata via BE proxy)
 */
function LinkNode({ id, data, selected }: NodeProps<CanvasNode>) {
  const { t } = useTranslation('canvas');
  const vm = useLinkNode(id, data);

  return (
    <>
      {/* Resizer - only visible when selected */}
      <SnapNodeResizer
        minWidth={150}
        minHeight={60}
        isVisible={selected}
        lineClassName="!border-primary-500"
        handleClassName="!h-3 !w-3 !rounded !border-2 !border-primary-500 !bg-white dark:!bg-gray-700"
      />

      <div
        className={cn(
          'group min-h-[60px] min-w-[150px] h-full w-full rounded-lg border-2 overflow-hidden transition-all duration-200',
          vm.colorClass,
          selected && 'ring-2 ring-primary-500 ring-offset-2 ring-offset-[var(--color-background)]',
          data.locked && 'cursor-not-allowed opacity-70'
        )}
        role="article"
        tabIndex={0}
        aria-current={selected ? "true" : undefined}
        aria-label={`Link node: ${vm.domain || 'no URL'}`}
        onDoubleClick={vm.handleDoubleClick}
        onTouchEnd={vm.handleDoubleTap}
      >
        {/* Connection handles - each position has both source and target for bidirectional edges */}
        <BaseNodeHandles />

        {/* Content */}
        <div className="flex h-full w-full flex-col p-3">
          {vm.isEditing ? (
            <input
              type="url"
              value={vm.url}
              onChange={(e) => vm.setUrl(e.target.value)}
              onBlur={vm.handleBlur}
              onKeyDown={vm.handleKeyDown}
              className="nodrag nowheel w-full bg-transparent text-sm text-[var(--color-text-primary)] outline-none"
              placeholder={t('nodes.enterUrl')}
              autoFocus
            />
          ) : (
            <>
              {/* OG image thumbnail — shown when available */}
              {vm.preview?.image && (
                <div className="mb-2 -mx-3 -mt-3 overflow-hidden rounded-t-lg h-20">
                  <img
                    src={vm.preview.image}
                    alt=""
                    loading="lazy"
                    className="h-full w-full object-cover"
                    onError={(e) => {
                      (e.target as HTMLImageElement).parentElement!.style.display = 'none';
                    }}
                  />
                </div>
              )}

              {/* URL Preview header row */}
              <div className="flex items-center gap-2">
                {/* Favicon / loading spinner */}
                {vm.isLoadingPreview ? (
                  <Loader2 className="h-4 w-4 shrink-0 animate-spin text-[var(--color-text-tertiary)]" aria-label={t('nodes.loadingPreview')} />
                ) : data.url ? (
                  <img
                    src={vm.faviconUrl}
                    alt=""
                    className="h-4 w-4 shrink-0"
                    onError={(e) => {
                      (e.target as HTMLImageElement).replaceWith(
                        Object.assign(document.createElement('span'), { className: 'h-4 w-4 shrink-0' })
                      );
                    }}
                  />
                ) : (
                  <Globe className="h-4 w-4 text-[var(--color-text-tertiary)]" />
                )}
                <span className="flex-1 truncate text-sm font-medium text-[var(--color-text-primary)]">
                  {vm.isLoadingPreview
                    ? vm.domain || t('nodes.noUrl')
                    : vm.preview?.title || vm.preview?.siteName || vm.domain || t('nodes.noUrl')}
                </span>
              </div>

              {/* URL */}
              {data.url && (
                <div className="mt-1 flex items-center gap-1">
                  <LinkIcon className="h-3 w-3 text-[var(--color-text-tertiary)]" aria-hidden="true" />
                  <span className="flex-1 truncate text-xs text-[var(--color-text-tertiary)]">
                    {data.url}
                  </span>
                </div>
              )}

              {/* OG description */}
              {vm.preview?.description && (
                <p className="mt-2 line-clamp-2 text-xs text-[var(--color-text-secondary)]">
                  {vm.preview.description}
                </p>
              )}

              {/* Open button */}
              {data.url && (
                <button
                  className="mt-auto flex items-center gap-1 self-end rounded bg-[var(--color-surface-elevated)] px-2 py-1 text-xs opacity-0 transition-opacity hover:bg-[var(--color-hover)] group-hover:opacity-100"
                  onClick={vm.handleOpenUrl}
                  aria-label={`Open link: ${vm.domain}`}
                >
                  <ExternalLink className="h-3 w-3" />
                  {t('nodes.openLink')}
                </button>
              )}
            </>
          )}
        </div>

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

export default memo(LinkNode);
