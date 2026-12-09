/**
 * Folder Tree Item
 * Single folder item in the sidebar tree with expand/collapse, drag-drop, and context menu
 */

import { memo, type KeyboardEvent } from 'react';
import { ChevronRight, Folder, FolderOpen } from 'lucide-react';

import { cn } from '@/lib/utils';
import { FolderContextMenu } from './FolderContextMenu';
import { useFolderTreeItem } from '@/hooks/useFolderTreeItem';
import type { FolderTreeNode } from '@/types';

// ============================================================================
// Types
// ============================================================================

export interface FolderTreeItemProps {
  folder: FolderTreeNode;
  depth: number;
  isSelected?: boolean;
}

// ============================================================================
// Helper Functions
// ============================================================================

/**
 * Get icon for folder based on its icon setting
 */
function getFolderIcon(icon?: string, isOpen?: boolean): React.ReactNode {
  if (icon) {
    const iconMap: Record<string, string> = {
      star: '\u2605',
      heart: '\u2665',
      bookmark: '\u{1F516}',
      flag: '\u{1F6A9}',
      archive: '\u{1F4E6}',
      inbox: '\u{1F4E5}',
      briefcase: '\u{1F4BC}',
    };
    if (iconMap[icon]) {
      return (
        <span className="flex h-4 w-4 items-center justify-center text-sm">
          {iconMap[icon]}
        </span>
      );
    }
  }

  return isOpen ? (
    <FolderOpen className="h-4 w-4" />
  ) : (
    <Folder className="h-4 w-4" />
  );
}

// ============================================================================
// Component
// ============================================================================

export const FolderTreeItem = memo(function FolderTreeItem({
  folder,
  depth,
  isSelected = false,
}: FolderTreeItemProps) {
  const {
    isEditing,
    editName,
    setEditName,
    inputRef,
    dragAttributes,
    dragListeners,
    setRefs,
    isItemDragging,
    isExpanded,
    isValidDropTarget,
    paddingLeft,
    hasChildren,
    handleToggleExpand,
    handleSelect,
    handleDoubleClick,
    handleStartRename,
    handleSaveRename,
    handleRenameKeyDown,
    handleColorChange,
    handleIconChange,
    onCreateSubfolder,
    onCreateCanvas,
    onMove,
    onDelete,
  } = useFolderTreeItem({ folder, depth });

  return (
    <FolderContextMenu
      folderId={folder.id}
      folderName={folder.name}
      onNewFolder={() => onCreateSubfolder?.(folder.id)}
      onNewCanvas={() => onCreateCanvas?.(folder.id)}
      onRename={handleStartRename}
      onColorChange={handleColorChange}
      onIconChange={handleIconChange}
      onMove={() => onMove?.(folder.id)}
      onDelete={() => onDelete?.(folder.id)}
      currentColor={folder.color}
      currentIcon={folder.icon}
    >
      <div
        ref={setRefs}
        className={cn(
          'group flex items-center gap-1 rounded-md py-1 pr-2 cursor-pointer transition-colors',
          isSelected && 'bg-primary-500/10',
          !isSelected && 'hover:bg-[var(--color-hover)]',
          isItemDragging && 'opacity-50',
          isValidDropTarget && 'ring-2 ring-primary-500 ring-inset bg-primary-500/5'
        )}
        style={{ paddingLeft }}
        onClick={handleSelect}
        onDoubleClick={handleDoubleClick}
        {...dragAttributes}
        {...dragListeners}
      >
        {/* Expand/Collapse toggle */}
        <button
          className={cn(
            'flex h-5 w-5 shrink-0 items-center justify-center rounded transition-colors',
            'hover:bg-[var(--color-hover)]',
            !hasChildren && 'invisible'
          )}
          onClick={handleToggleExpand}
          tabIndex={-1}
        >
          <ChevronRight
            className={cn(
              'h-3.5 w-3.5 text-[var(--color-text-tertiary)] transition-transform',
              isExpanded && 'rotate-90'
            )}
          />
        </button>

        {/* Folder icon */}
        <span
          className={cn(
            'flex h-5 w-5 shrink-0 items-center justify-center',
            folder.color ? '' : 'text-[var(--color-text-secondary)]'
          )}
          style={folder.color ? { color: folder.color } : undefined}
        >
          {getFolderIcon(folder.icon, isExpanded)}
        </span>

        {/* Folder name */}
        {isEditing ? (
          <input
            ref={inputRef}
            type="text"
            value={editName}
            onChange={(e) => setEditName(e.target.value)}
            onKeyDown={handleRenameKeyDown as (e: KeyboardEvent<HTMLInputElement>) => void}
            onBlur={handleSaveRename}
            className={cn(
              'flex-1 min-w-0 rounded px-1 py-0.5 text-sm',
              'bg-[var(--color-background)] border border-primary-500',
              'focus:outline-none'
            )}
            onClick={(e) => e.stopPropagation()}
          />
        ) : (
          <span
            className={cn(
              'flex-1 truncate text-sm',
              isSelected
                ? 'text-primary-500 font-medium'
                : 'text-[var(--color-text-primary)]'
            )}
          >
            {folder.name}
          </span>
        )}

        {/* Item count badge */}
        {hasChildren && !isExpanded && (
          <span className="shrink-0 rounded-full bg-[var(--color-hover)] px-1.5 py-0.5 text-[10px] text-[var(--color-text-tertiary)]">
            {folder.children.length + folder.canvases.length}
          </span>
        )}
      </div>
    </FolderContextMenu>
  );
});

export default FolderTreeItem;
