import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { Download } from 'lucide-react';
import { Button } from '@d-sket/design-system';
import { usePwaInstallPrompt } from '@/hooks/usePwaInstallPrompt';

export function LandingHeader() {
  const { t } = useTranslation('landing');
  const { canInstall, install } = usePwaInstallPrompt();

  return (
    <header className="lp-header">
      <a className="lp-skip-link" href="#main-content">{t('designNav.skip')}</a>
      <nav className="lp-header-inner" aria-label={t('designNav.primary')}>
        <a className="lp-wordmark" href="#landing-top" aria-label="D-Sket Canvas">
          <img src="/favicon.svg" alt="" width="30" height="30" />
          <span>D-Sket Canvas</span>
        </a>
        <div className="lp-account-links">
          {canInstall && (
            <Button type="button" variant="ghost" className="lp-install" onClick={() => void install()}
              aria-label={t('header.installApp')} title={t('header.installApp')}>
              <Download aria-hidden="true" />
              <span className="lp-install-label">{t('header.installApp')}</span>
            </Button>
          )}
          <Link to="/auth/login">{t('header.login')}</Link>
          <Button asChild size="sm" className="lp-signup">
            <Link to="/auth/register">{t('designNav.signup')}</Link>
          </Button>
        </div>
      </nav>
    </header>
  );
}
