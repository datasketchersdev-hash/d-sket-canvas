import { Link } from 'react-router-dom';
import { Lock } from 'lucide-react';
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

export type GuestActionKey = 'ai' | 'history' | 'meeting' | 'share' | 'save';

interface GuestActionGateProps {
  open: boolean;
  action: GuestActionKey | null;
  onOpenChange: (open: boolean) => void;
}

export function GuestActionGate({ open, action, onOpenChange }: GuestActionGateProps) {
  const { t } = useTranslation('editor');
  const actionLabel = action ? t(`guest.actions.${action}`) : t('guest.actions.save');

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Lock className="h-5 w-5 text-primary-500" />
            {t('guest.gateTitle', { action: actionLabel })}
          </DialogTitle>
        </DialogHeader>
        <DialogBody>
          <p className="text-sm text-[var(--color-text-secondary)]">
            {t('guest.gateMessage')}
          </p>
        </DialogBody>
        <DialogFooter>
          <Button variant="ghost" onClick={() => onOpenChange(false)}>
            {t('guest.continueEditing')}
          </Button>
          <Button variant="primary" asChild>
            <Link to="/auth/login" state={{ from: { pathname: '/canvas/guest' }, guestAction: action }}>
              {t('guest.signIn')}
            </Link>
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
