import { useEffect } from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { Home } from 'lucide-react';

import { Button } from '@d-sket/design-system';

/**
 * 404 Not Found page
 *
 * Displayed when a user navigates to an unknown route.
 * Provides a clear message and a link back to the home page.
 */
export default function NotFound() {
  const { t } = useTranslation('common');

  // #664: Set document title for accessibility
  useEffect(() => {
    document.title = `${t('notFound.title')} — D-Sket Canvas`;
  }, [t]);

  return (
    <div
      className="flex min-h-screen flex-col items-center justify-center px-4 py-12"
      data-testid="not-found"
    >
      {/* Logo */}
      <Link to="/" aria-label={t('notFound.logoAriaLabel')} className="mb-8 inline-flex items-center gap-2">
        <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-gradient-ai">
          <span className="text-xl font-bold text-white" aria-hidden="true">D</span>
        </div>
      </Link>

      {/* 404 indicator */}
      <p className="text-sm font-semibold uppercase tracking-widest text-primary-500">
        404
      </p>

      {/* Title */}
      <h1 className="mt-3 text-2xl font-semibold text-[var(--color-text-primary)]">
        {t('notFound.title')}
      </h1>

      {/* Description */}
      <p className="mt-2 text-sm text-[var(--color-text-secondary)]">
        {t('notFound.description')}
      </p>

      {/* Go home button */}
      <Button
        asChild
        variant="primary"
        size="md"
        className="mt-8 gap-2"
      >
        <Link to="/">
          <Home className="h-4 w-4" />
          {t('notFound.goHome')}
        </Link>
      </Button>
    </div>
  );
}
