import { FolderInput, Trash2 } from 'lucide-react';
import { useTranslation } from 'react-i18next';

import {
  Button,
  Dialog,
  DialogBody,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@d-sket/design-system';
import { useClaimCanvasModalVM } from '@/hooks/mvvm/useClaimCanvasModalVM';

interface ClaimCanvasModalProps {
  enabled: boolean;
}

export function ClaimCanvasModal({ enabled }: ClaimCanvasModalProps) {
  const { t } = useTranslation('editor');
  const vm = useClaimCanvasModalVM({ enabled });

  return (
    <Dialog open={vm.open} onOpenChange={vm.setOpen}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <FolderInput className="h-5 w-5 text-primary-500" />
            {t('guest.claimTitle')}
          </DialogTitle>
        </DialogHeader>
        <DialogBody className="space-y-3">
          <p className="text-sm text-[var(--color-text-secondary)]">{t('guest.claimMessage')}</p>
          {vm.guestCanvas && (
            <p className="text-xs text-[var(--color-text-tertiary)]">
              {t('guest.claimSummary', {
                name: vm.guestCanvas.name,
                count: vm.guestCanvas.nodes.length,
              })}
            </p>
          )}
        </DialogBody>
        <DialogFooter className="flex-wrap">
          <Button variant="ghost" onClick={vm.handleLater} disabled={vm.isClaiming}>
            {t('guest.later')}
          </Button>
          <Button
            variant="ghost"
            onClick={vm.handleDiscard}
            disabled={vm.isClaiming}
            className="gap-2"
          >
            <Trash2 className="h-4 w-4" />
            {t('guest.discard')}
          </Button>
          <Button variant="primary" onClick={vm.handleClaim} isLoading={vm.isClaiming}>
            {t('guest.saveToWorkspace')}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
