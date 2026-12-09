import { ArrowUp } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import './footer.css';

export function LandingFooter() {
  const { t } = useTranslation('landing');

  return (
    <footer className="lp-colophon">
      <div className="lp-colophon__inner">
        <div className="lp-colophon__line">
          <small>© {new Date().getFullYear()} D-Sket Canvas</small>
          <nav aria-label={t('designNav.footer')}>
            <a href="#landing-top">
              {t('designNav.top')} <ArrowUp size={15} aria-hidden="true" />
            </a>
          </nav>
        </div>
        <p className="lp-colophon__wordmark" lang="en">
          <img src="/favicon.svg" alt="" width="48" height="48" />D-Sket Canvas
        </p>
      </div>
    </footer>
  );
}
