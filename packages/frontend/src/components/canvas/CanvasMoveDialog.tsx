/**
 * CanvasMoveDialog
 * 캔버스 폴더 이동 다이얼로그 (MoveFolderDialog 래핑)
 */

import { memo } from 'react';

import { MoveFolderDialog } from '@/components/sidebar/MoveFolderDialog';

export interface CanvasMoveDialogProps {
  isOpen: boolean;
  onClose: () => void;
  canvasId: string;
  canvasName: string;
  currentFolderId?: string | null | undefined;
}

export const CanvasMoveDialog = memo(function CanvasMoveDialog({
  isOpen,
  onClose,
  canvasId,
  canvasName,
  currentFolderId,
}: CanvasMoveDialogProps) {
  return (
    <MoveFolderDialog
      isOpen={isOpen}
      onClose={onClose}
      itemId={canvasId}
      itemName={canvasName}
      itemType="canvas"
      currentParentId={currentFolderId ?? null}
    />
  );
});

export default CanvasMoveDialog;
