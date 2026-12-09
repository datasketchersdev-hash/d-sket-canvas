/**
 * useCanvasContextMenu — ViewModel for `<CanvasContextMenu>` (#1272, EPIC #1202 Phase 1)
 *
 * Encapsulates the delete-confirmation dialog state, its open/confirm
 * handlers, and the formatted "Are you sure …" description string.
 *
 * Pure extraction — handler bodies, the confirmation copy, and the
 * `onDelete?.()` call shape are preserved verbatim. Behavior diff vs. View = 0.
 */
import { useCallback, useState } from 'react';

export interface UseCanvasContextMenuArgs {
  canvasName: string;
  onDelete?: () => void;
}

export interface UseCanvasContextMenuResult {
  isDeleteDialogOpen: boolean;
  setIsDeleteDialogOpen: (open: boolean) => void;
  handleDeleteClick: () => void;
  handleDeleteConfirm: () => void;
  deleteDescription: string;
}

export function useCanvasContextMenu({
  canvasName,
  onDelete,
}: UseCanvasContextMenuArgs): UseCanvasContextMenuResult {
  const [isDeleteDialogOpen, setIsDeleteDialogOpen] = useState(false);

  const handleDeleteClick = useCallback(() => {
    setIsDeleteDialogOpen(true);
  }, []);

  const handleDeleteConfirm = useCallback(() => {
    onDelete?.();
    setIsDeleteDialogOpen(false);
  }, [onDelete]);

  return {
    isDeleteDialogOpen,
    setIsDeleteDialogOpen,
    handleDeleteClick,
    handleDeleteConfirm,
    deleteDescription: `Are you sure you want to delete "${canvasName}"? This action cannot be undone.`,
  };
}
