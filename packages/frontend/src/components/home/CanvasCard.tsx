/**
 * CanvasCard — 캔버스 카드 컴포넌트
 * 그리드/리스트 뷰 모두 지원, DnD draggable, hover prefetch
 */

import { memo, useCallback } from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { Clock, Star } from 'lucide-react';
import { useDraggable } from '@dnd-kit/core';

import { cn, formatRelativeTime } from '@/lib/utils';
import { CanvasCardMenu } from '@/components/canvas/CanvasCardMenu';
import type { CanvasCardData, ViewMode } from './types';
import { useCanvasCardPrefetch } from './useCanvasCardPrefetch';

interface CanvasCardProps {
  canvas: CanvasCardData;
  viewMode: ViewMode;
  /** 드래그 후 클릭 차단 플래그 */
  isDragActive?: boolean;
  /** DragOverlay 내부 렌더링 여부 — true이면 DnD 비활성화 */
  isOverlay?: boolean;
}

export const CanvasCard = memo(function CanvasCard({ canvas, viewMode, isDragActive, isOverlay }: CanvasCardProps) {
  const { t } = useTranslation('home');
  const { attributes, listeners, setNodeRef, isDragging } = useDraggable({
    id: `canvas-${canvas.id}`,
    data: { type: 'canvas', canvasId: canvas.id, canvasName: canvas.name },
    disabled: isOverlay,
  });

  // #857: DnD aria attributes
  const dndAriaProps = {
    'aria-roledescription': t('home:card.draggable', 'Draggable canvas'),
    'aria-label': canvas.name,
  };

  // 드래그 중 링크 클릭 차단
  const handleClick = useCallback(
    (e: React.MouseEvent) => {
      if (isDragActive && isDragging) e.preventDefault();
    },
    [isDragActive, isDragging],
  );

  const handlePrefetch = useCanvasCardPrefetch(canvas.id, isOverlay);

  if (viewMode === 'list') {
    return (
      <div ref={setNodeRef} {...listeners} {...attributes} {...dndAriaProps} className={cn(isDragging && 'opacity-30')}>
        <Link
          to={`/canvas/${canvas.id}`}
          onClick={handleClick}
          onMouseEnter={handlePrefetch}
          onFocus={handlePrefetch}
          className={cn(
            'group flex items-center gap-4 rounded-lg border px-4 py-3 transition-all duration-200',
            'border-[var(--glass-border)] bg-[var(--glass-bg-panel)] backdrop-blur-xl shadow-xl',
            'hover:border-primary-500/50 hover:shadow-md',
          )}
        >
          <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-[var(--color-background-secondary)]">
            <div className="grid grid-cols-2 gap-0.5 opacity-30">
              {Array.from({ length: 4 }).map((_, i) => (
                <div key={i} className="h-1.5 w-1.5 rounded-sm bg-[var(--color-border-strong)]" />
              ))}
            </div>
          </div>
          <div className="flex-1 min-w-0">
            <h3 className="text-sm font-medium text-[var(--color-text-primary)] truncate">{canvas.name}</h3>
            <div className="flex items-center gap-3 text-xs text-[var(--color-text-tertiary)]">
              <span className="flex items-center gap-1">
                <Clock className="h-3 w-3" />
                {formatRelativeTime(canvas.updatedAt)}
              </span>
              <span>{t('home:card.nodes', { count: canvas.nodeCount })}</span>
            </div>
          </div>
          <div onClick={(e) => e.preventDefault()}>
            <CanvasCardMenu canvasId={canvas.id} canvasName={canvas.name} folderId={canvas.folderId} />
          </div>
        </Link>
      </div>
    );
  }

  return (
    <div ref={setNodeRef} {...listeners} {...attributes} {...dndAriaProps} className={cn(isDragging && 'opacity-30')}>
      <Link
        to={`/canvas/${canvas.id}`}
        onClick={handleClick}
        onMouseEnter={handlePrefetch}
        onFocus={handlePrefetch}
        className={cn(
          'group relative flex flex-col overflow-hidden rounded-xl border transition-all duration-200',
          'border-[var(--glass-border)] bg-[var(--glass-bg-panel)] backdrop-blur-xl shadow-xl',
          'hover:border-primary-500/50 hover:shadow-lg hover:shadow-primary-500/5',
        )}
      >
        <div className="relative aspect-video bg-[var(--color-background-secondary)]">
          <div className="absolute inset-0 flex items-center justify-center">
            <div className="grid grid-cols-3 gap-2 p-4 opacity-30">
              {Array.from({ length: 6 }).map((_, i) => (
                <div key={i} className="h-4 w-8 rounded bg-[var(--color-border-strong)]" />
              ))}
            </div>
          </div>
          {canvas.starred && (
            <div className="absolute left-2 top-2">
              <Star className="h-4 w-4 fill-warning-500 text-warning-500" />
            </div>
          )}
          <div className="absolute right-2 top-2">
            <CanvasCardMenu canvasId={canvas.id} canvasName={canvas.name} folderId={canvas.folderId} />
          </div>
        </div>
        <div className="flex flex-1 flex-col p-4">
          <h3 className="font-semibold text-[var(--color-text-primary)] line-clamp-1">{canvas.name}</h3>
          {canvas.description && (
            <p className="mt-1 text-sm text-[var(--color-text-secondary)] line-clamp-2">{canvas.description}</p>
          )}
          <div className="mt-auto flex items-center gap-3 pt-3 text-xs text-[var(--color-text-tertiary)]">
            <span className="flex items-center gap-1">
              <Clock className="h-3 w-3" />
              {formatRelativeTime(canvas.updatedAt)}
            </span>
            <span>{t('card.nodes', { count: canvas.nodeCount })}</span>
          </div>
        </div>
      </Link>
    </div>
  );
});
