/**
 * useCanvasCardDialogs
 * Dialog open/close state management for CanvasCardMenu.
 *
 * Manages all 5 modal dialogs (rename, share, export, move, delete) plus
 * the dropdown menu open state so that opening any dialog always closes
 * the menu first.
 */

import { useState, useCallback } from 'react';

export interface UseCanvasCardDialogsReturn {
  // Dropdown menu
  isMenuOpen: boolean;
  setIsMenuOpen: (open: boolean) => void;

  // Dialog open states
  isRenameOpen: boolean;
  isShareOpen: boolean;
  isExportOpen: boolean;
  isMoveOpen: boolean;
  isDeleteOpen: boolean;

  // Close setters (used directly by dialog components)
  setIsRenameOpen: (open: boolean) => void;
  setIsShareOpen: (open: boolean) => void;
  setIsExportOpen: (open: boolean) => void;
  setIsMoveOpen: (open: boolean) => void;
  setIsDeleteOpen: (open: boolean) => void;

  // Menu-item click handlers — close the dropdown then open the dialog
  openRenameDialog: () => void;
  openShareDialog: () => void;
  openExportDialog: () => void;
  openMoveDialog: () => void;
  openDeleteDialog: () => void;
}

export function useCanvasCardDialogs(): UseCanvasCardDialogsReturn {
  const [isMenuOpen, setIsMenuOpen] = useState(false);
  const [isRenameOpen, setIsRenameOpen] = useState(false);
  const [isShareOpen, setIsShareOpen] = useState(false);
  const [isExportOpen, setIsExportOpen] = useState(false);
  const [isMoveOpen, setIsMoveOpen] = useState(false);
  const [isDeleteOpen, setIsDeleteOpen] = useState(false);

  const openRenameDialog = useCallback(() => {
    setIsMenuOpen(false);
    setIsRenameOpen(true);
  }, []);

  const openShareDialog = useCallback(() => {
    setIsMenuOpen(false);
    setIsShareOpen(true);
  }, []);

  const openExportDialog = useCallback(() => {
    setIsMenuOpen(false);
    setIsExportOpen(true);
  }, []);

  const openMoveDialog = useCallback(() => {
    setIsMenuOpen(false);
    setIsMoveOpen(true);
  }, []);

  const openDeleteDialog = useCallback(() => {
    setIsMenuOpen(false);
    setIsDeleteOpen(true);
  }, []);

  return {
    isMenuOpen,
    setIsMenuOpen,
    isRenameOpen,
    isShareOpen,
    isExportOpen,
    isMoveOpen,
    isDeleteOpen,
    setIsRenameOpen,
    setIsShareOpen,
    setIsExportOpen,
    setIsMoveOpen,
    setIsDeleteOpen,
    openRenameDialog,
    openShareDialog,
    openExportDialog,
    openMoveDialog,
    openDeleteDialog,
  };
}
