import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';

export function LandingFooter() {
  const { t } = useTranslation('landing');

  return (
    <footer className="border-t border-[var(--color-border)] px-6 py-6">
      <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-4">
        <p className="text-xs text-[var(--color-text-secondary)]">
          {t('footer.copyright')}
        </p>
        <nav className="flex items-center gap-4 text-xs text-[var(--color-text-secondary)]">
          <Link to="/auth/login" className="transition-colors hover:text-[var(--color-text-primary)]">
            {t('footer.login')}
          </Link>
          <Link
            to="/auth/register"
            className="font-medium text-primary-500 transition-colors hover:text-primary-600"
          >
            {t('footer.getStartedFree')}
          </Link>
        </nav>
      </div>
    </footer>
  );
}
