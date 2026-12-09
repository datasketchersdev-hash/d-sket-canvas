import { Link } from 'react-router-dom';
import { LogIn } from 'lucide-react';
import { useTranslation } from 'react-i18next';

import { Button } from '@d-sket/design-system';

export function GuestBanner() {
  const { t } = useTranslation('editor');

  return (
    <div
      role="status"
      className="flex shrink-0 items-center justify-between gap-3 border-b border-primary-200 bg-primary-50 px-4 py-2 dark:border-primary-900 dark:bg-primary-950"
      data-testid="guest-banner"
    >
      <div className="min-w-0">
        <p className="text-sm font-semibold text-primary-900 dark:text-primary-100">
          {t('guest.bannerTitle')}
        </p>
        <p className="text-xs text-primary-700 dark:text-primary-300">
          {t('guest.bannerMessage')}
        </p>
      </div>
      <Button variant="primary" size="sm" asChild className="shrink-0 gap-2">
        <Link to="/auth/login" state={{ from: { pathname: '/canvas/guest' } }}>
          <LogIn className="h-4 w-4" />
          {t('guest.signIn')}
        </Link>
      </Button>
    </div>
  );
}
