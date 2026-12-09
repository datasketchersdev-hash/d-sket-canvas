/**
 * Move Folder Dialog
 * Modal dialog for moving a folder or canvas to a different location
 */

import { memo, useCallback } from 'react';
import { Dialog, DialogContent, DialogTitle, DialogDescription, DialogClose } from '@d-sket/design-system';
import { X, FolderInput, Folder, ChevronRight, Home, Check } from 'lucide-react';

import { Button } from '@d-sket/design-system';
import { cn } from '@/lib/utils';
import type { FolderTreeNode, DragItemType } from '@/types';
import { useMoveFolderDialog } from '@/hooks/useMoveFolderDialog';

// ============================================================================
// Types
// ============================================================================

export interface MoveFolderDialogProps {
  isOpen: boolean;
  onClose: () => void;
  itemId: string;
  itemName: string;
  itemType: DragItemType;
  currentParentId: string | null;
}

// ============================================================================
// Folder Selector Item
// ============================================================================

interface FolderSelectorItemProps {
  folder: FolderTreeNode;
  depth: number;
  selectedId: string | null;
  onSelect: (id: string | null) => void;
  disabledIds: Set<string>;
  expandedIds: Set<string>;
  onToggleExpand: (id: string) => void;
}

const FolderSelectorItem = memo(function FolderSelectorItem({
  folder,
  depth,
  selectedId,
  onSelect,
  disabledIds,
  expandedIds,
  onToggleExpand,
}: FolderSelectorItemProps) {
  const isExpanded = expandedIds.has(folder.id);
  const isSelected = selectedId === folder.id;
  const isDisabled = disabledIds.has(folder.id);
  const hasChildren = folder.children.length > 0;

  const paddingLeft = 16 + depth * 20;

  const handleClick = useCallback(() => {
    if (!isDisabled) {
      onSelect(folder.id);
    }
  }, [folder.id, isDisabled, onSelect]);

  const handleToggle = useCallback(
    (e: React.MouseEvent) => {
      e.stopPropagation();
      onToggleExpand(folder.id);
    },
    [folder.id, onToggleExpand]
  );

  return (
    <>
      <div
        className={cn(
          'flex items-center gap-2 rounded-md py-2 pr-3 cursor-pointer transition-colors',
          isSelected && 'bg-primary-500/10 ring-1 ring-primary-500',
          !isSelected && !isDisabled && 'hover:bg-[var(--color-hover)]',
          isDisabled && 'opacity-50 cursor-not-allowed'
        )}
        style={{ paddingLeft }}
        onClick={handleClick}
      >
        {/* Expand toggle */}
        <button
          className={cn(
            'flex h-5 w-5 shrink-0 items-center justify-center rounded',
            hasChildren
              ? 'hover:bg-[var(--color-hover)]'
              : 'invisible'
          )}
          onClick={handleToggle}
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
        <Folder
          className={cn(
            'h-4 w-4 shrink-0',
            folder.color ? '' : 'text-[var(--color-text-secondary)]'
          )}
          style={folder.color ? { color: folder.color } : undefined}
        />

        {/* Folder name */}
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

        {/* Selected indicator */}
        {isSelected && <Check className="h-4 w-4 text-primary-500 shrink-0" />}
      </div>

      {/* Children */}
      {isExpanded &&
        folder.children.map((child) => (
          <FolderSelectorItem
            key={child.id}
            folder={child}
            depth={depth + 1}
            selectedId={selectedId}
            onSelect={onSelect}
            disabledIds={disabledIds}
            expandedIds={expandedIds}
            onToggleExpand={onToggleExpand}
          />
        ))}
    </>
  );
});

// ============================================================================
// Main Component
// ============================================================================

export const MoveFolderDialog = memo(function MoveFolderDialog({
  isOpen,
  onClose,
  itemId,
  itemName,
  itemType,
  currentParentId,
}: MoveFolderDialogProps) {
  const {
    tree,
    isLoading,
    error,
    selectedParentId,
    expandedIds,
    disabledIds,
    isRootSelected,
    handleToggleExpand,
    handleMove,
    handleSelectRoot,
    setSelectedParentId,
  } = useMoveFolderDialog({ isOpen, onClose, itemId, itemType, currentParentId });

  return (
    <Dialog open={isOpen} onOpenChange={(open) => !open && onClose()}>
      <DialogContent
        size="lg"
        showCloseButton={false}
        className="w-[calc(100%-2rem)]"
        onClick={(e) => e.stopPropagation()}
        onPointerDown={(e) => e.stopPropagation()}
      >
          {/* Header */}
          <div className="flex items-center justify-between p-6 pb-4">
            <div className="flex items-center gap-3">
              <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-primary-100 dark:bg-primary-900">
                <FolderInput className="h-5 w-5 text-primary-500" />
              </div>
              <div>
                <DialogTitle>
                  Move &quot;{itemName}&quot;
                </DialogTitle>
                <DialogDescription>
                  Select a destination folder
                </DialogDescription>
              </div>
            </div>
            <DialogClose asChild>
              <button
                className="rounded-lg p-2 hover:bg-[var(--color-hover)] transition-colors"
                aria-label="Close"
              >
                <X className="h-5 w-5 text-[var(--color-text-tertiary)]" />
              </button>
            </DialogClose>
          </div>

          {/* Folder list */}
          <div className="flex-1 overflow-y-auto px-6" style={{ maxHeight: '50vh', minHeight: '200px' }}>
            {/* Root option */}
            <div
              className={cn(
                'flex items-center gap-2 rounded-md py-2 px-4 cursor-pointer transition-colors mb-2',
                isRootSelected && 'bg-primary-500/10 ring-1 ring-primary-500',
                !isRootSelected && 'hover:bg-[var(--color-hover)]'
              )}
              onClick={handleSelectRoot}
            >
              <Home className="h-4 w-4 text-[var(--color-text-secondary)]" />
              <span
                className={cn(
                  'flex-1 text-sm',
                  isRootSelected
                    ? 'text-primary-500 font-medium'
                    : 'text-[var(--color-text-primary)]'
                )}
              >
                Workspace Root
              </span>
              {isRootSelected && <Check className="h-4 w-4 text-primary-500" />}
            </div>

            {/* Folder tree */}
            <div className="border-t border-[var(--color-border)] pt-2">
              {tree.length === 0 ? (
                <div className="flex flex-col items-center justify-center py-8 text-center">
                  <Folder className="h-8 w-8 text-[var(--color-text-tertiary)] mb-2 opacity-50" />
                  <p className="text-sm text-[var(--color-text-tertiary)]">
                    No folders yet
                  </p>
                  <p className="text-xs text-[var(--color-text-tertiary)] mt-1">
                    Create a folder first to organize your items
                  </p>
                </div>
              ) : (
                tree.map((folder) => (
                  <FolderSelectorItem
                    key={folder.id}
                    folder={folder}
                    depth={0}
                    selectedId={selectedParentId}
                    onSelect={setSelectedParentId}
                    disabledIds={disabledIds}
                    expandedIds={expandedIds}
                    onToggleExpand={handleToggleExpand}
                  />
                ))
              )}
            </div>
          </div>

          {/* Error message */}
          {error && (
            <div className="px-6 py-2">
              <p className="text-sm text-error-500">{error}</p>
            </div>
          )}

          {/* Actions */}
          <div className="flex justify-end gap-3 p-6 pt-4 border-t border-[var(--color-border)]">
            <Button variant="ghost" onClick={onClose} disabled={isLoading}>
              Cancel
            </Button>
            <Button
              variant="primary"
              onClick={handleMove}
              isLoading={isLoading}
              disabled={selectedParentId === currentParentId}
            >
              {selectedParentId === null ? 'Move to Root' : 'Move to Folder'}
            </Button>
          </div>
      </DialogContent>
    </Dialog>
  );
});

export default MoveFolderDialog;
