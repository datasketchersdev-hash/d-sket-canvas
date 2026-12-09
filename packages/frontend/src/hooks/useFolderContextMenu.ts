/**
 * useFolderContextMenu — FolderContextMenu ViewModel 훅 (#1271)
 *
 * MVVM Phase 1: sidebar/FolderContextMenu 비즈 로직을 View에서 분리.
 * - 상태: isDeleteDialogOpen
 * - 번역: t (home), tCommon (common)
 * - 핸들러: handleDeleteClick, handleDeleteConfirm
 */

import { useState, useCallback } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from '@/store/toastStore';

// ── ViewModel interface ────────────────────────────────────────────────────────

export interface UseFolderContextMenuParams {
  folderName: string;
  onDelete?: () => void;
}

export interface UseFolderContextMenuReturn {
  // i18n
  t: ReturnType<typeof useTranslation>['t'];
  tCommon: ReturnType<typeof useTranslation>['t'];
  // state
  isDeleteDialogOpen: boolean;
  setIsDeleteDialogOpen: (open: boolean) => void;
  // handlers
  handleDeleteClick: () => void;
  handleDeleteConfirm: () => Promise<void>;
}

// ── hook ──────────────────────────────────────────────────────────────────────

export function useFolderContextMenu({
  onDelete,
}: UseFolderContextMenuParams): UseFolderContextMenuReturn {
  const { t } = useTranslation('home');
  const { t: tCommon } = useTranslation('common');
  const [isDeleteDialogOpen, setIsDeleteDialogOpen] = useState(false);

  const handleDeleteClick = useCallback(() => {
    setIsDeleteDialogOpen(true);
  }, []);

  const handleDeleteConfirm = useCallback(async () => {
    setIsDeleteDialogOpen(false);
    try {
      await (onDelete?.() as Promise<void> | void);
      toast.success(t('folderMenu.deleteSuccess'));
    } catch {
      toast.error(t('folderMenu.deleteError'));
    }
  }, [onDelete, t]);

  return {
    t,
    tCommon,
    isDeleteDialogOpen,
    setIsDeleteDialogOpen,
    handleDeleteClick,
    handleDeleteConfirm,
  };
}
