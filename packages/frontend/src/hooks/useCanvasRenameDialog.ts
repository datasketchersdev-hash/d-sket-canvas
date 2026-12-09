/**
 * useCanvasRenameDialog — CanvasRenameDialog ViewModel 훅 (#1254)
 *
 * MVVM Phase 1: canvas/CanvasRenameDialog 비즈 로직을 View에서 분리.
 * - 상태: name
 * - 번역: t (canvas)
 * - 핸들러: handleSubmit, handleOpenChange
 */

import { useState } from 'react';
import { useTranslation } from 'react-i18next';

// ── ViewModel interface ────────────────────────────────────────────────────────

export interface UseCanvasRenameDialogParams {
  canvasName: string;
  onClose: () => void;
  onRename: (newName: string) => Promise<void>;
}

export interface UseCanvasRenameDialogReturn {
  t: ReturnType<typeof useTranslation>['t'];
  name: string;
  setName: (name: string) => void;
  handleSubmit: (e: React.FormEvent) => Promise<void>;
  handleOpenChange: (open: boolean) => void;
  isSubmitDisabled: (isLoading: boolean) => boolean;
}

// ── hook ──────────────────────────────────────────────────────────────────────

export function useCanvasRenameDialog({
  canvasName,
  onClose,
  onRename,
}: UseCanvasRenameDialogParams): UseCanvasRenameDialogReturn {
  const { t } = useTranslation('canvas');
  const [name, setName] = useState(canvasName);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (name.trim() && name !== canvasName) {
      await onRename(name.trim());
    }
  };

  const handleOpenChange = (open: boolean) => {
    if (open) {
      setName(canvasName);
    } else {
      onClose();
    }
  };

  const isSubmitDisabled = (isLoading: boolean) =>
    !name.trim() || name === canvasName || isLoading;

  return {
    t,
    name,
    setName,
    handleSubmit,
    handleOpenChange,
    isSubmitDisabled,
  };
}
