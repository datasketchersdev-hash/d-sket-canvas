/**
 * CanvasDeleteDialog
 * 캔버스 삭제 확인 다이얼로그 (AlertDialog 래핑)
 */

import { memo } from 'react';
import { useTranslation } from 'react-i18next';

import { AlertDialog } from '@d-sket/design-system';

export interface CanvasDeleteDialogProps {
  isOpen: boolean;
  onOpenChange: (open: boolean) => void;
  canvasId: string;
  canvasName: string;
  onConfirm: () => Promise<void>;
  isLoading: boolean;
}

export const CanvasDeleteDialog = memo(function CanvasDeleteDialog({
  isOpen,
  onOpenChange,
  canvasName,
  onConfirm,
  isLoading,
}: CanvasDeleteDialogProps) {
  const { t } = useTranslation('canvas');

  return (
    <AlertDialog
      open={isOpen}
      onOpenChange={onOpenChange}
      title={t('delete.title')}
      description={t('delete.description', { name: canvasName })}
      onConfirm={onConfirm}
      confirmText={t('delete.confirm')}
      variant="danger"
      isLoading={isLoading}
    />
  );
});

export default CanvasDeleteDialog;
