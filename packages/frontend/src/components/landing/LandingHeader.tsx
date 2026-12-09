import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { Button } from '@d-sket/design-system';

export function LandingHeader() {
  const { t } = useTranslation('landing');

  return (
    <header className="fixed top-0 z-50 w-full border-b border-[var(--color-border)] bg-background/80 backdrop-blur-sm">
      {/* #877: Skip navigation link for keyboard/screen reader users */}
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:absolute focus:top-2 focus:left-2 focus:z-[100] focus:rounded-lg focus:bg-[var(--color-button-primary)] focus:px-4 focus:py-2 focus:text-sm focus:font-medium focus:text-[color:var(--color-button-primary-foreground)]"
      >
        {t('header.skipToContent', 'Skip to content')}
      </a>
      <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-2 px-3 sm:gap-4 sm:px-6">
        {/* Logo */}
        <Link to="/" aria-label="D-Sket Canvas" className="flex min-w-0 shrink items-center gap-2">
          <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-gradient-ai">
            <span className="text-sm font-bold text-white">D</span>
          </div>
          <span className="hidden whitespace-nowrap text-base font-semibold text-gradient-ai min-[360px]:block">D-Sket Canvas</span>
        </Link>

        {/* Nav */}
        <nav className="flex shrink-0 items-center gap-1.5 sm:gap-3">
          <Button variant="ghost" size="sm" asChild>
            <Link to="/auth/login">{t('header.login')}</Link>
          </Button>
          <Button variant="ai" size="sm" asChild>
            <Link to="/auth/register" className="whitespace-nowrap">{t('header.getStarted')}</Link>
          </Button>
        </nav>
      </div>
    </header>
  );
}
