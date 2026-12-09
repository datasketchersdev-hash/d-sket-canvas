/**
 * CanvasRenameDialog
 * 캔버스 이름 변경 다이얼로그
 */

import { memo } from 'react';

import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
  DialogBody,
} from '@d-sket/design-system';
import { Input } from '@d-sket/design-system';
import { FormDialogActions, FormField } from '@/components/common';
import { useCanvasRenameDialog } from '@/hooks/useCanvasRenameDialog';

export interface CanvasRenameDialogProps {
  isOpen: boolean;
  onClose: () => void;
  canvasId: string;
  canvasName: string;
  onRename: (newName: string) => Promise<void>;
  isLoading: boolean;
}

export const CanvasRenameDialog = memo(function CanvasRenameDialog({
  isOpen,
  onClose,
  canvasName,
  onRename,
  isLoading,
}: CanvasRenameDialogProps) {
  const { t, name, setName, handleSubmit, handleOpenChange, isSubmitDisabled } =
    useCanvasRenameDialog({ canvasName, onClose, onRename });

  return (
    <Dialog open={isOpen} onOpenChange={handleOpenChange}>
      <DialogContent size="sm">
        <DialogHeader>
          <DialogTitle>{t('rename.title')}</DialogTitle>
          <DialogDescription>{t('rename.description')}</DialogDescription>
        </DialogHeader>
        <form onSubmit={handleSubmit}>
          <DialogBody>
            <FormField id="canvas-name" label={t('rename.label')}>
              <Input
                id="canvas-name"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder={t('rename.placeholder')}
                autoFocus
              />
            </FormField>
          </DialogBody>
          <DialogFooter>
            <FormDialogActions
              cancelText={t('common:cancel')}
              submitText={t('rename.submit')}
              isLoading={isLoading}
              onCancel={onClose}
              submitDisabled={isSubmitDisabled(isLoading)}
            />
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
});

export default CanvasRenameDialog;
