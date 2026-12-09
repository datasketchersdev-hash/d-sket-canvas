/**
 * useCanvasCardMenu — ViewModel for CanvasCardMenu (#1233)
 *
 * Combines dialog state (useCanvasCardDialogs) and mutation actions
 * (useCanvasCardActions) with navigation handlers into a single hook.
 */
import { useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';

import { useCanvasCardDialogs } from './useCanvasCardDialogs';
import { useCanvasCardActions } from './useCanvasCardActions';

export interface UseCanvasCardMenuOptions {
  canvasId: string;
  canvasName: string;
  folderId?: string | null;
}

export function useCanvasCardMenu({ canvasId, canvasName }: UseCanvasCardMenuOptions) {
  const { t } = useTranslation('canvas');
  const navigate = useNavigate();

  const dialogs = useCanvasCardDialogs();

  const actions = useCanvasCardActions({
    canvasId,
    canvasName,
    onRenameSettled: () => dialogs.setIsRenameOpen(false),
    onDeleteSuccess: () => dialogs.setIsDeleteOpen(false),
  });

  const handleOpen = useCallback(() => {
    navigate(`/canvas/${canvasId}`);
  }, [canvasId, navigate]);

  const handleOpenNewTab = useCallback(() => {
    window.open(`/canvas/${canvasId}`, '_blank');
  }, [canvasId]);

  const handleDuplicate = useCallback(() => {
    dialogs.setIsMenuOpen(false);
    actions.duplicateMutation.mutate();
  }, [actions.duplicateMutation, dialogs]);

  // Wraps actions.handleMoveClose to also close the move dialog
  const handleMoveClose = useCallback(() => {
    dialogs.setIsMoveOpen(false);
    actions.handleMoveClose();
  }, [dialogs, actions]);

  return {
    t,
    ...dialogs,
    ...actions,
    handleOpen,
    handleOpenNewTab,
    handleDuplicate,
    handleMoveClose,
  };
}
