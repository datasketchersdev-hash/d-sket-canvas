/**
 * useCanvasTreeItem — ViewModel for `<CanvasTreeItem>` (#1269, EPIC #1202 Phase 1)
 *
 * Encapsulates the sidebar canvas item's drag binding, inline-rename state
 * + focus effect, all keyboard / mouse handlers, navigation, and the
 * indentation formula (12 + depth*16 + 20 chevron). View becomes pure render.
 *
 * Pure extraction — handler bodies, drag-data shape, useEffect deps,
 * paddingLeft constants are preserved verbatim. Behavior diff vs. View = 0.
 */
import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type KeyboardEvent,
} from 'react';
import { useNavigate } from 'react-router-dom';
import { useDraggable } from '@dnd-kit/core';

import { useFolderStore } from '@/store/folderStore';
import { useDragDropContext } from '@/components/sidebar/DragDropProvider';
import { useTreeContext } from '@/components/sidebar/TreeContext';
import type { CanvasSummary, DragItem } from '@/types';

export interface UseCanvasTreeItemArgs {
  canvas: CanvasSummary;
  parentId: string | null;
  depth: number;
}

export interface UseCanvasTreeItemResult {
  // Edit state
  isEditing: boolean;
  editName: string;
  setEditName: (next: string) => void;
  inputRef: React.RefObject<HTMLInputElement>;

  // Drag binding
  setDragRef: (el: HTMLElement | null) => void;
  dragAttributes: ReturnType<typeof useDraggable>['attributes'];
  dragListeners: ReturnType<typeof useDraggable>['listeners'];
  isItemDragging: boolean;

  // Tree context callbacks (proxied so the View doesn't import the context)
  onMove?: (canvasId: string) => void;
  onDuplicate?: (canvasId: string) => void;
  onShare?: (canvasId: string) => void;
  onExport?: (canvasId: string) => void;
  onDelete?: (canvasId: string) => void;

  // Handlers
  handleSelect: () => void;
  handleDoubleClick: () => void;
  handleOpenNewTab: () => void;
  handleStartRename: () => void;
  handleSaveRename: () => void;
  handleCancelRename: () => void;
  handleRenameKeyDown: (e: KeyboardEvent<HTMLInputElement>) => void;
  handleKeyDown: (e: KeyboardEvent<HTMLDivElement>) => void;

  // Layout
  paddingLeft: number;
}

export function useCanvasTreeItem({
  canvas,
  parentId,
  depth,
}: UseCanvasTreeItemArgs): UseCanvasTreeItemResult {
  const navigate = useNavigate();
  const { setSelectedCanvas } = useFolderStore();
  useDragDropContext(); // Access context for drag state (matches pre-refactor side-effect call).
  const {
    onCanvasSelect: onSelect,
    onRenameCanvas: onRename,
    onDeleteCanvas: onDelete,
    onDuplicateCanvas: onDuplicate,
    onMoveCanvas: onMove,
    onShareCanvas: onShare,
    onExportCanvas: onExport,
  } = useTreeContext();

  const [isEditing, setIsEditing] = useState(false);
  const [editName, setEditName] = useState(canvas.name);
  const inputRef = useRef<HTMLInputElement>(null);

  // Drag configuration
  const dragItem: DragItem = {
    type: 'canvas',
    id: canvas.id,
    name: canvas.name,
    parentId,
  };

  const {
    attributes: dragAttributes,
    listeners: dragListeners,
    setNodeRef: setDragRef,
    isDragging: isItemDragging,
  } = useDraggable({
    id: canvas.id,
    data: { item: dragItem },
  });

  const handleSelect = useCallback(() => {
    setSelectedCanvas(canvas.id);
    onSelect?.(canvas.id);
  }, [canvas.id, setSelectedCanvas, onSelect]);

  const handleDoubleClick = useCallback(() => {
    navigate(`/canvas/${canvas.id}`);
  }, [canvas.id, navigate]);

  const handleOpenNewTab = useCallback(() => {
    window.open(`/canvas/${canvas.id}`, '_blank');
  }, [canvas.id]);

  const handleStartRename = useCallback(() => {
    setEditName(canvas.name);
    setIsEditing(true);
  }, [canvas.name]);

  const handleSaveRename = useCallback(() => {
    const trimmedName = editName.trim();
    if (trimmedName && trimmedName !== canvas.name) {
      onRename?.(canvas.id, trimmedName);
    }
    setIsEditing(false);
  }, [editName, canvas.id, canvas.name, onRename]);

  const handleCancelRename = useCallback(() => {
    setEditName(canvas.name);
    setIsEditing(false);
  }, [canvas.name]);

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
    [handleSaveRename, handleCancelRename],
  );

  // Focus input when editing starts
  useEffect(() => {
    if (isEditing && inputRef.current) {
      inputRef.current.focus();
      inputRef.current.select();
    }
  }, [isEditing]);

  const handleKeyDown = useCallback(
    (e: KeyboardEvent<HTMLDivElement>) => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        handleSelect();
      }
    },
    [handleSelect],
  );

  // Calculate indentation (account for folder chevron space)
  const paddingLeft = 12 + depth * 16 + 20; // +20 for chevron space

  return {
    isEditing,
    editName,
    setEditName,
    inputRef,
    setDragRef,
    dragAttributes,
    dragListeners,
    isItemDragging,
    onMove,
    onDuplicate,
    onShare,
    onExport,
    onDelete,
    handleSelect,
    handleDoubleClick,
    handleOpenNewTab,
    handleStartRename,
    handleSaveRename,
    handleCancelRename,
    handleRenameKeyDown,
    handleKeyDown,
    paddingLeft,
  };
}
