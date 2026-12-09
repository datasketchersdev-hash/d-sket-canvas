/**
 * Canvas Tree Item
 * Single canvas item in the sidebar tree with drag-drop and context menu
 */

import { memo } from 'react';
import { FileText, Image } from 'lucide-react';

import { cn, formatRelativeTime } from '@/lib/utils';
import { CanvasContextMenu } from './CanvasContextMenu';
import { useCanvasTreeItem } from '@/hooks/useCanvasTreeItem';
import type { CanvasSummary } from '@/types';

// ============================================================================
// Types
// ============================================================================

export interface CanvasTreeItemProps {
  canvas: CanvasSummary;
  parentId: string | null;
  depth: number;
  isSelected?: boolean;
}

// ============================================================================
// Component
// ============================================================================

export const CanvasTreeItem = memo(function CanvasTreeItem({
  canvas,
  parentId,
  depth,
  isSelected = false,
}: CanvasTreeItemProps) {
  const vm = useCanvasTreeItem({ canvas, parentId, depth });

  return (
    <CanvasContextMenu
      canvasId={canvas.id}
      canvasName={canvas.name}
      onRename={vm.handleStartRename}
      onMove={() => vm.onMove?.(canvas.id)}
      onDuplicate={() => vm.onDuplicate?.(canvas.id)}
      onShare={() => vm.onShare?.(canvas.id)}
      onExport={() => vm.onExport?.(canvas.id)}
      onOpenNewTab={vm.handleOpenNewTab}
      onDelete={() => vm.onDelete?.(canvas.id)}
    >
      <div
        ref={vm.setDragRef}
        {...vm.dragAttributes}
        {...vm.dragListeners}
        role="button"
        tabIndex={0}
        aria-label={canvas.name}
        aria-selected={isSelected}
        className={cn(
          'group flex items-center gap-2 rounded-md py-1 pr-2 cursor-pointer transition-colors',
          isSelected && 'bg-primary-500/10',
          !isSelected && 'hover:bg-[var(--color-hover)]',
          vm.isItemDragging && 'opacity-50'
        )}
        style={{ paddingLeft: vm.paddingLeft }}
        onClick={vm.handleSelect}
        onDoubleClick={vm.handleDoubleClick}
        onKeyDown={vm.handleKeyDown}
      >
        {/* Canvas icon/thumbnail */}
        <span className="flex h-5 w-5 shrink-0 items-center justify-center">
          {canvas.thumbnailUrl ? (
            <Image className="h-4 w-4 text-[var(--color-text-secondary)]" />
          ) : (
            <FileText className="h-4 w-4 text-[var(--color-text-secondary)]" />
          )}
        </span>

        {/* Canvas name */}
        {vm.isEditing ? (
          <input
            ref={vm.inputRef}
            type="text"
            value={vm.editName}
            onChange={(e) => vm.setEditName(e.target.value)}
            onKeyDown={vm.handleRenameKeyDown}
            onBlur={vm.handleSaveRename}
            className={cn(
              'flex-1 min-w-0 rounded px-1 py-0.5 text-sm',
              'bg-[var(--color-background)] border border-primary-500',
              'focus:outline-none'
            )}
            onClick={(e) => e.stopPropagation()}
          />
        ) : (
          <div className="flex-1 min-w-0">
            <span
              className={cn(
                'block truncate text-sm',
                isSelected
                  ? 'text-primary-500 font-medium'
                  : 'text-[var(--color-text-primary)]'
              )}
            >
              {canvas.name}
            </span>
            {/* Updated time - shown on hover */}
            <span className="hidden group-hover:block text-[10px] text-[var(--color-text-tertiary)] truncate">
              {formatRelativeTime(canvas.updatedAt)}
            </span>
          </div>
        )}
      </div>
    </CanvasContextMenu>
  );
});

export default CanvasTreeItem;
