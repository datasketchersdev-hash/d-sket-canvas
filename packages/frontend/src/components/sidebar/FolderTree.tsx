/**
 * Folder Tree
 * Recursive tree view for folders and canvases in the sidebar
 */

import { memo } from 'react';
import { useDroppable } from '@dnd-kit/core';
import * as ScrollArea from '@radix-ui/react-scroll-area';
import { Folder as FolderIcon, AlertTriangle } from 'lucide-react';
import { useTranslation } from 'react-i18next';

import { cn } from '@/lib/utils';
import { useFolderTree } from '@/hooks/useFolderTree';
import { FolderTreeItem } from './FolderTreeItem';
import { CanvasTreeItem } from './CanvasTreeItem';
import { DragDropProvider, useDragDropContext } from './DragDropProvider';
import { TreeProvider } from './TreeContext';
import type { FolderTreeNode, CanvasSummary } from '@/types';
import { Spinner } from '@/components/common/Loaders';

// ============================================================================
// Types
// ============================================================================

export interface FolderTreeProps {
  workspaceId: string;
  rootCanvases?: CanvasSummary[];
  onFolderSelect?: (folderId: string | null) => void;
  onCanvasSelect?: (canvasId: string) => void;
  onCreateFolder?: (parentId: string | null) => void;
  onCreateCanvas?: (folderId: string | null) => void;
  onDeleteFolder?: (folderId: string) => void;
  onDeleteCanvas?: (canvasId: string) => void;
  onMoveFolder?: (folderId: string) => void;
  onMoveCanvas?: (canvasId: string) => void;
  onDuplicateCanvas?: (canvasId: string) => void;
  onShareCanvas?: (canvasId: string) => void;
  onExportCanvas?: (canvasId: string) => void;
  onRenameCanvas?: (canvasId: string, newName: string) => void;
}

// ============================================================================
// Tree Node Renderer — reads callbacks from TreeContext, no prop drilling
// ============================================================================

interface TreeNodeRendererProps {
  nodes: FolderTreeNode[];
  depth: number;
  selectedFolderId: string | null;
  selectedCanvasId: string | null;
  expandedFolders: Set<string>;
}

const TreeNodeRenderer = memo(function TreeNodeRenderer({
  nodes,
  depth,
  selectedFolderId,
  selectedCanvasId,
  expandedFolders,
}: TreeNodeRendererProps) {
  return (
    <>
      {nodes.map((folder) => {
        const isExpanded = expandedFolders.has(folder.id);
        const isSelected = selectedFolderId === folder.id;

        return (
          <div key={folder.id}>
            {/* Folder item */}
            <FolderTreeItem
              folder={folder}
              depth={depth}
              isSelected={isSelected}
            />

            {/* Children (if expanded) */}
            {isExpanded && (
              <>
                {/* Child folders */}
                {folder.children.length > 0 && (
                  <TreeNodeRenderer
                    nodes={folder.children}
                    depth={depth + 1}
                    selectedFolderId={selectedFolderId}
                    selectedCanvasId={selectedCanvasId}
                    expandedFolders={expandedFolders}
                  />
                )}

                {/* Canvases in folder */}
                {folder.canvases.map((canvas) => (
                  <CanvasTreeItem
                    key={canvas.id}
                    canvas={canvas}
                    parentId={folder.id}
                    depth={depth + 1}
                    isSelected={selectedCanvasId === canvas.id}
                  />
                ))}
              </>
            )}
          </div>
        );
      })}
    </>
  );
});

// ============================================================================
// Root Drop Zone
// ============================================================================

interface RootDropZoneProps {
  children: React.ReactNode;
}

const RootDropZone = memo(function RootDropZone({ children }: RootDropZoneProps) {
  const { isDragging } = useDragDropContext();

  const { setNodeRef, isOver } = useDroppable({
    id: 'root',
    data: {
      type: 'root',
      accepts: ['folder', 'canvas'],
      parentId: null,
    },
  });

  const isValidDropTarget = isDragging && isOver;

  return (
    <div
      ref={setNodeRef}
      className={cn(
        'flex-1 min-h-[200px] transition-colors',
        isValidDropTarget && 'bg-primary-500/5'
      )}
    >
      {children}
    </div>
  );
});

// ============================================================================
// Empty State
// ============================================================================

const EmptyState = memo(function EmptyState() {
  const { t } = useTranslation('common');
  return (
    <div className="flex flex-col items-center justify-center py-8 px-4 text-center">
      <div className="flex h-12 w-12 items-center justify-center rounded-full bg-[var(--color-hover)]">
        <FolderIcon className="h-6 w-6 text-[var(--color-text-tertiary)]" />
      </div>
      <p className="mt-3 text-sm font-medium text-[var(--color-text-primary)]">
        {t('folderTree.empty.title')}
      </p>
      <p className="mt-1 text-xs text-[var(--color-text-tertiary)]">
        {t('folderTree.empty.description')}
      </p>
    </div>
  );
});

// ============================================================================
// Loading State
// ============================================================================

const LoadingState = memo(function LoadingState() {
  return (
    <div className="flex items-center justify-center py-8">
      <Spinner size="md" />
    </div>
  );
});

// ============================================================================
// Main Component (Inner)
// ============================================================================

const FolderTreeInner = memo(function FolderTreeInner({
  workspaceId,
  rootCanvases = [],
  onFolderSelect,
  onCanvasSelect,
  onCreateFolder,
  onCreateCanvas,
  onDeleteFolder,
  onDeleteCanvas,
  onMoveFolder,
  onMoveCanvas,
  onDuplicateCanvas,
  onShareCanvas,
  onExportCanvas,
  onRenameCanvas,
}: FolderTreeProps) {
  const vm = useFolderTree({
    workspaceId,
    onFolderSelect,
    onCanvasSelect,
    onDeleteFolder,
    onDeleteCanvas,
  });
  const { t } = vm;

  if (vm.isLoading) {
    return <LoadingState />;
  }

  if (vm.fetchError) {
    return (
      <div className="flex flex-col items-center justify-center py-8 px-4 text-center gap-2">
        <AlertTriangle className="h-6 w-6 text-[var(--color-error,#ef4444)]" />
        <p className="text-sm text-[var(--color-text-secondary)]">{vm.fetchError}</p>
      </div>
    );
  }

  const hasContent = vm.tree.length > 0 || rootCanvases.length > 0;

  return (
    <TreeProvider
      value={{
        onFolderSelect: vm.handleFolderSelect,
        onCanvasSelect: vm.handleCanvasSelect,
        onCreateFolder,
        onCreateCanvas,
        onDeleteFolder,
        onDeleteCanvas,
        onMoveFolder,
        onMoveCanvas,
        onDuplicateCanvas,
        onShareCanvas,
        onExportCanvas,
        onRenameCanvas,
      }}
    >
      <ScrollArea.Root className="flex-1 overflow-hidden">
        <ScrollArea.Viewport className="h-full w-full">
          <div
            ref={vm.treeRef}
            className="py-1"
            onKeyDown={vm.handleKeyDown}
            tabIndex={0}
            role="tree"
            aria-label={t('folderTree.ariaLabel')}
          >
            <RootDropZone>
              {!hasContent ? (
                <EmptyState />
              ) : (
                <>
                  {/* Root-level folders */}
                  <TreeNodeRenderer
                    nodes={vm.tree}
                    depth={0}
                    selectedFolderId={vm.selectedFolderId}
                    selectedCanvasId={vm.selectedCanvasId}
                    expandedFolders={vm.expandedFolders}
                  />

                  {/* Root-level canvases */}
                  {rootCanvases.map((canvas) => (
                    <CanvasTreeItem
                      key={canvas.id}
                      canvas={canvas}
                      parentId={null}
                      depth={0}
                      isSelected={vm.selectedCanvasId === canvas.id}
                    />
                  ))}
                </>
              )}
            </RootDropZone>
          </div>
        </ScrollArea.Viewport>
        <ScrollArea.Scrollbar
          className="flex w-2.5 touch-none select-none bg-transparent p-0.5 transition-colors duration-150 ease-out hover:bg-[var(--color-hover)]"
          orientation="vertical"
        >
          <ScrollArea.Thumb className="relative flex-1 rounded-full bg-[var(--color-border)]" />
        </ScrollArea.Scrollbar>
      </ScrollArea.Root>
    </TreeProvider>
  );
});

// ============================================================================
// Main Component (Wrapper with DnD Provider)
// ============================================================================

export const FolderTree = memo(function FolderTree(props: FolderTreeProps) {
  return (
    <DragDropProvider>
      <FolderTreeInner {...props} />
    </DragDropProvider>
  );
});

export default FolderTree;
