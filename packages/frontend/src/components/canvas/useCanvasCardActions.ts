/**
 * useCanvasCardActions
 * CanvasCardMenu에서 사용하는 duplicate/rename/delete 뮤테이션 로직
 */

import { useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { useMutation, useQueryClient } from '@tanstack/react-query';

import { logger } from '@/lib/logger';
import { toast } from '@/hooks/mvvm/useToastVM';
import { getErrorMessage } from '@/lib/errors';
import { duplicateCanvas, deleteCanvas, updateCanvas } from '@/lib/api/canvas';
import type { CanvasListResponse } from '@/lib/api/canvas';
import { queryKeys } from '@/lib/queryKeys';

export interface UseCanvasCardActionsOptions {
  canvasId: string;
  canvasName: string;
  onRenameSettled: () => void;
  onDeleteSuccess: () => void;
}

export function useCanvasCardActions({
  canvasId,
  canvasName,
  onRenameSettled,
  onDeleteSuccess,
}: UseCanvasCardActionsOptions) {
  const { t } = useTranslation('canvas');
  const navigate = useNavigate();
  const queryClient = useQueryClient();

  const duplicateMutation = useMutation({
    mutationFn: () => duplicateCanvas(canvasId, `${canvasName} (Copy)`),
    onSuccess: (data) => {
      queryClient.invalidateQueries({ queryKey: queryKeys.canvases.all() });
      navigate(`/canvas/${data.id}`);
    },
    onError: (error) => {
      logger.error('Failed to duplicate canvas:', error);
      toast.error(t('error.failedToDuplicate'), getErrorMessage(error));
    },
  });

  // Rename mutation — 낙관적 업데이트 (#113)
  const renameMutation = useMutation({
    mutationFn: (newName: string) => updateCanvas(canvasId, { name: newName }),
    onMutate: async (newName) => {
      await queryClient.cancelQueries({ queryKey: queryKeys.canvases.all() });
      const snapshot = queryClient.getQueriesData<CanvasListResponse>({
        queryKey: queryKeys.canvases.all(),
      });
      queryClient.setQueriesData<CanvasListResponse>(
        { queryKey: queryKeys.canvases.all() },
        (old) => {
          if (!old?.items) return old;
          return {
            ...old,
            items: old.items.map((c) =>
              c.id === canvasId ? { ...c, name: newName } : c
            ),
          };
        }
      );
      return { snapshot };
    },
    onError: (error, _newName, ctx) => {
      ctx?.snapshot.forEach(([queryKey, data]) => {
        queryClient.setQueryData(queryKey, data);
      });
      logger.error('Failed to rename canvas:', error);
      toast.error(t('error.failedToRename'), getErrorMessage(error));
    },
    onSettled: () => {
      queryClient.invalidateQueries({ queryKey: queryKeys.canvases.all() });
      onRenameSettled();
    },
  });

  const deleteMutation = useMutation({
    mutationFn: () => deleteCanvas(canvasId),
    onSuccess: () => {
      queryClient.removeQueries({ queryKey: queryKeys.canvases.detail(canvasId) });
      queryClient.invalidateQueries({ queryKey: queryKeys.canvases.all() });
      onDeleteSuccess();
    },
    onError: (error) => {
      logger.error('Failed to delete canvas:', error);
      toast.error(t('error.failedToDelete'), getErrorMessage(error));
    },
  });

  const handleRenameSubmit = useCallback(
    async (newName: string) => { await renameMutation.mutateAsync(newName); },
    [renameMutation]
  );

  const handleDeleteConfirm = useCallback(
    async () => { await deleteMutation.mutateAsync(); },
    [deleteMutation]
  );

  const handleMoveClose = useCallback(() => {
    queryClient.invalidateQueries({ queryKey: queryKeys.canvases.all() });
    queryClient.invalidateQueries({ queryKey: queryKeys.folders.all() });
  }, [queryClient]);

  return {
    duplicateMutation,
    renameMutation,
    deleteMutation,
    handleRenameSubmit,
    handleDeleteConfirm,
    handleMoveClose,
  };
}
