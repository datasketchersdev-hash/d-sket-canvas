import { ArrowRight } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';
import { Button } from '@d-sket/design-system';
import { useLandingPlans } from '@/components/landing/useLandingPlans';
import { formatPriceKrw } from '@/lib/utils';
import './pricing.css';

function BetaAccessCard({ title, time, validity }: { title: string; time: string; validity: string }) {
  return (
    <li className="lp-pricing__plan">
      <h3>{title}</h3>
      <p className="lp-pricing__amount"><strong>{time}</strong></p>
      <p className="lp-pricing__beta-detail">{validity}</p>
    </li>
  );
}

export function PricingSection() {
  const { t, i18n } = useTranslation('landing');
  const { plans, paymentsEnabled, betaAccess, isLoading, fetchError, billingInterval, setBillingInterval, retry } = useLandingPlans();
  const activePlans = plans.filter((plan) => plan.isActive);
  const freeBeta = paymentsEnabled === false;
  const allowPaidCatalog = paymentsEnabled === true ||
    (paymentsEnabled === undefined && import.meta.env.VITE_APP_ENV !== 'production');
  const showPlans = !isLoading && !fetchError && allowPaidCatalog && activePlans.length > 0;
  const yearly = billingInterval === 'yearly';
  const number = new Intl.NumberFormat(i18n.resolvedLanguage || i18n.language);

  function limit(value: number) {
    return value < 0 ? t('designPricing.unlimited') : number.format(value);
  }

  return (
    <section className="lp-pricing" id="pricing" aria-labelledby="lp-pricing-title">
      <div className="lp-pricing__inner">
        <div className="lp-pricing__intro">
          <div>
            <h2 id="lp-pricing-title">{t(freeBeta ? 'betaPricing.title' : 'designPricing.title')}</h2>
            {freeBeta && <p>{t('betaPricing.description')}</p>}
            {showPlans && <p>{t('designPricing.description')}</p>}
          </div>
          {showPlans && (
            <div className="lp-pricing__switch" role="group" aria-label={t('designPricing.interval')}>
              {(['monthly', 'yearly'] as const).map((interval) => (
                <Button
                  key={interval}
                  type="button"
                  size="sm"
                  variant={billingInterval === interval ? 'primary' : 'ghost'}
                  aria-pressed={billingInterval === interval}
                  onClick={() => setBillingInterval(interval)}
                >
                  {t(`designPricing.${interval}`)}
                </Button>
              ))}
            </div>
          )}
        </div>

        {isLoading ? (
          <p className="lp-pricing__notice" role="status">{t('designPricing.loading')}</p>
        ) : freeBeta ? (
          betaAccess ? (
            <>
              <ul className="lp-pricing__plans" aria-label={t('betaPricing.allowances')}>
                <BetaAccessCard
                  title={t('betaPricing.standardTitle')}
                  time={t('betaPricing.minutes', { minutes: number.format(betaAccess.standardMinutes) })}
                  validity={t('betaPricing.standardValidity', { days: number.format(betaAccess.validityDays) })}
                />
                <BetaAccessCard
                  title={t('betaPricing.couponTitle')}
                  time={t('betaPricing.minutes', { minutes: number.format(betaAccess.couponMinutes) })}
                  validity={t('betaPricing.couponValidity', { days: number.format(betaAccess.validityDays) })}
                />
              </ul>
              <p className="lp-pricing__beta-note">{t('betaPricing.couponTerms')}</p>
            </>
          ) : <p className="lp-pricing__beta-note">{t('betaPricing.limitsAfterLogin')}</p>
        ) : !showPlans ? (
          <div className="lp-pricing__notice">
            <p role="status">{t(fetchError || !allowPaidCatalog ? 'pricing.loadError' : 'designPricing.noPlans')}</p>
            <button type="button" className="lp-pricing__text-action" onClick={retry}>
              {t('common.retry')}
            </button>
          </div>
        ) : (
          <ul className="lp-pricing__plans" aria-label={t('designPricing.title')}>
            {activePlans.map((plan) => (
              <li key={plan.id} className="lp-pricing__plan" data-plan={plan.type}>
                <h3>{plan.name}</h3>
                <p className="lp-pricing__amount">
                  <strong>{formatPriceKrw(yearly ? plan.yearlyPriceKrw : plan.monthlyPriceKrw)}</strong>
                  <span>{t(yearly ? 'designPricing.perYear' : 'designPricing.perMonth')}</span>
                </p>
                <dl className="lp-pricing__limits">
                  <div>
                    <dt>{t('designPricing.credits')}</dt>
                    <dd>{limit(plan.monthlyCredits)}</dd>
                  </div>
                  <div>
                    <dt>{t('designPricing.members')}</dt>
                    <dd>{limit(plan.features.maxTeamMembers)}</dd>
                  </div>
                  <div>
                    <dt>{t('designPricing.canvases')}</dt>
                    <dd>{limit(plan.features.maxCanvasesPerWorkspace)}</dd>
                  </div>
                </dl>
              </li>
            ))}
          </ul>
        )}

        <div className="lp-pricing__actions">
          <Button asChild className="lp-pricing__register">
            <Link to="/auth/register">
              {t('designPricing.register')} <ArrowRight aria-hidden="true" />
            </Link>
          </Button>
          <Link className="lp-pricing__text-action" to={freeBeta ? '/terms' : '/canvas/guest'}>
            {t(freeBeta ? 'betaPricing.terms' : 'designPricing.tryGuest')}
          </Link>
        </div>
      </div>
    </section>
  );
}
