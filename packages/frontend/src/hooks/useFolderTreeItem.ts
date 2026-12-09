/**
 * useFolderTreeItem — FolderTreeItem ViewModel 훅 (#1268)
 *
 * MVVM Phase 1: sidebar/FolderTreeItem 비즈 로직을 View에서 분리.
 * - 상태: isEditing, editName, inputRef
 * - DnD: useDraggable, useDroppable, setRefs
 * - 파생: isValidDropTarget, paddingLeft, hasChildren, folderIcon(data)
 * - 핸들러: toggle, select, doubleClick, rename CRUD, color/icon change
 */

import { useState, useCallback, useRef, useEffect, type KeyboardEvent } from 'react';
import { useDraggable, useDroppable } from '@dnd-kit/core';
import { logger } from '@/lib/logger';
import { useFolderStore, useIsFolderExpanded } from '@/store/folderStore';
import { useDragDropContext } from '@/components/sidebar/DragDropProvider';
import { useTreeContext } from '@/components/sidebar/TreeContext';
import type { FolderTreeNode, DragItem } from '@/types';

// ── ViewModel interface ────────────────────────────────────────────────────────

export interface UseFolderTreeItemParams {
  folder: FolderTreeNode;
  depth: number;
}

export interface UseFolderTreeItemReturn {
  // state
  isEditing: boolean;
  editName: string;
  setEditName: (name: string) => void;
  inputRef: React.RefObject<HTMLInputElement>;
  // dnd
  dragAttributes: ReturnType<typeof useDraggable>['attributes'];
  dragListeners: ReturnType<typeof useDraggable>['listeners'];
  setRefs: (node: HTMLDivElement | null) => void;
  isItemDragging: boolean;
  // store
  isExpanded: boolean;
  // derived
  isValidDropTarget: boolean;
  paddingLeft: number;
  hasChildren: boolean;
  // handlers
  handleToggleExpand: (e: React.MouseEvent) => void;
  handleSelect: () => void;
  handleDoubleClick: () => void;
  handleStartRename: () => void;
  handleSaveRename: () => Promise<void>;
  handleCancelRename: () => void;
  handleRenameKeyDown: (e: KeyboardEvent<HTMLInputElement>) => void;
  handleColorChange: (color: string | undefined) => Promise<void>;
  handleIconChange: (icon: string | undefined) => Promise<void>;
  // context callbacks (forwarded for JSX use)
  onCreateSubfolder: ((parentId: string) => void) | undefined;
  onCreateCanvas: ((parentId: string) => void) | undefined;
  onMove: ((folderId: string) => void) | undefined;
  onDelete: ((folderId: string) => void) | undefined;
}

// ── hook ──────────────────────────────────────────────────────────────────────

export function useFolderTreeItem({
  folder,
  depth,
}: UseFolderTreeItemParams): UseFolderTreeItemReturn {
  const {
    onFolderSelect: onSelect,
    onCreateFolder: onCreateSubfolder,
    onCreateCanvas,
    onDeleteFolder: onDelete,
    onMoveFolder: onMove,
  } = useTreeContext();
  const { toggleExpanded, updateFolder } = useFolderStore();
  const isExpanded = useIsFolderExpanded(folder.id);
  const { isDragging, dropTarget } = useDragDropContext();

  const [isEditing, setIsEditing] = useState(false);
  const [editName, setEditName] = useState(folder.name);
  const inputRef = useRef<HTMLInputElement>(null);

  // Drag configuration
  const dragItem: DragItem = {
    type: 'folder',
    id: folder.id,
    name: folder.name,
    parentId: folder.parentId,
  };

  const {
    attributes: dragAttributes,
    listeners: dragListeners,
    setNodeRef: setDragRef,
    isDragging: isItemDragging,
  } = useDraggable({
    id: folder.id,
    data: { item: dragItem },
  });

  const {
    setNodeRef: setDropRef,
    isOver,
  } = useDroppable({
    id: folder.id,
    data: {
      type: 'folder',
      accepts: ['folder', 'canvas'],
      parentId: folder.parentId,
    },
  });

  // Combine drag and drop refs
  const setRefs = useCallback(
    (node: HTMLDivElement | null) => {
      setDragRef(node);
      setDropRef(node);
    },
    [setDragRef, setDropRef]
  );

  // Handle expand/collapse toggle
  const handleToggleExpand = useCallback(
    (e: React.MouseEvent) => {
      e.stopPropagation();
      toggleExpanded(folder.id);
    },
    [folder.id, toggleExpanded]
  );

  // Handle folder selection
  const handleSelect = useCallback(() => {
    onSelect?.(folder.id);
  }, [folder.id, onSelect]);

  // Handle double-click to open/enter
  const handleDoubleClick = useCallback(() => {
    if (!isExpanded) {
      toggleExpanded(folder.id);
    }
    onSelect?.(folder.id);
  }, [folder.id, isExpanded, toggleExpanded, onSelect]);

  // Handle rename start
  const handleStartRename = useCallback(() => {
    setEditName(folder.name);
    setIsEditing(true);
  }, [folder.name]);

  // Handle rename save
  const handleSaveRename = useCallback(async () => {
    const trimmedName = editName.trim();
    if (trimmedName && trimmedName !== folder.name) {
      try {
        await updateFolder(folder.id, { name: trimmedName });
      } catch (error) {
        logger.error('Failed to rename folder:', error);
        setEditName(folder.name);
      }
    }
    setIsEditing(false);
  }, [editName, folder.id, folder.name, updateFolder]);

  // Handle rename cancel
  const handleCancelRename = useCallback(() => {
    setEditName(folder.name);
    setIsEditing(false);
  }, [folder.name]);

  // Handle keyboard events for rename
  const handleRenameKeyDown = useCallback(
    (e: KeyboardEvent<HTMLInputElement>) => {
      if (e.key === 'Enter') {
        e.preventDefault();
        handleSaveRename();
      } else if (e.key === 'Escape') {
        e.preventDefault();
        handleCancelRename();
      }
    },
    [handleSaveRename, handleCancelRename]
  );

  // Focus input when editing starts
  useEffect(() => {
    if (isEditing && inputRef.current) {
      inputRef.current.focus();
      inputRef.current.select();
    }
  }, [isEditing]);

  // Handle color change
  const handleColorChange = useCallback(
    async (color: string | undefined) => {
      try {
        await updateFolder(folder.id, { color });
      } catch (error) {
        logger.error('Failed to update folder color:', error);
      }
    },
    [folder.id, updateFolder]
  );

  // Handle icon change
  const handleIconChange = useCallback(
    async (icon: string | undefined) => {
      try {
        await updateFolder(folder.id, { icon });
      } catch (error) {
        logger.error('Failed to update folder icon:', error);
      }
    },
    [folder.id, updateFolder]
  );

  const isValidDropTarget = isDragging && isOver && dropTarget?.id === folder.id;
  const paddingLeft = 12 + depth * 16;
  const hasChildren = folder.children.length > 0 || folder.canvases.length > 0;

  return {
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
    handleCancelRename,
    handleRenameKeyDown,
    handleColorChange,
    handleIconChange,
    onCreateSubfolder,
    onCreateCanvas,
    onMove,
    onDelete,
  };
}
