import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';
import { Button } from '@d-sket/design-system';
import {
  analyticsAvailable, getAnalyticsConsent, setAnalyticsConsent, stopAnalytics, trackPageView,
  type AnalyticsConsent as Consent,
} from '@/lib/analytics';

export function AnalyticsConsent({ page }: { page: string }) {
  const { t } = useTranslation('common');
  const [consent, setConsent] = useState(getAnalyticsConsent);
  const [editing, setEditing] = useState(false);

  useEffect(() => {
    if (!analyticsAvailable) return;
    function synchronize() {
      const current = getAnalyticsConsent();
      if (consent === 'granted' && current !== 'granted') stopAnalytics();
      if (current !== consent) setConsent(current);
    }
    window.addEventListener('storage', synchronize);
    return () => window.removeEventListener('storage', synchronize);
  }, [consent]);

  useEffect(() => {
    if (consent === 'granted') trackPageView(page);
  }, [consent, page]);

  if (!analyticsAvailable) return null;

  function choose(next: Consent) {
    setAnalyticsConsent(next);
    setConsent(next);
    setEditing(false);
  }

  return (
    <div className="fixed bottom-4 left-4 right-4 z-40 sm:right-auto sm:max-w-sm">
      {!consent || editing ? (
        <section aria-label={t('analytics.title')} className="rounded-xl border border-[var(--glass-border)] bg-[var(--glass-bg-panel)] p-4 text-[var(--color-text-primary)] shadow-lg backdrop-blur-xl">
          <h2 className="text-sm font-semibold">{t('analytics.title')}</h2>
          <p className="mt-1 text-sm text-[var(--color-text-secondary)]">{t('analytics.description')}</p>
          <div className="mt-3 flex flex-wrap items-center gap-2">
            <Button type="button" variant="outline" size="sm" onClick={() => choose('denied')}>{t('analytics.decline')}</Button>
            <Button type="button" variant="outline" size="sm" onClick={() => choose('granted')}>{t('analytics.accept')}</Button>
            <Button asChild variant="link" size="sm"><Link to="/privacy">{t('analytics.privacy')}</Link></Button>
          </div>
        </section>
      ) : (
        <Button type="button" variant="secondary" size="sm" onClick={() => setEditing(true)}>
          {t('analytics.settings')}
        </Button>
      )}
    </div>
  );
}
