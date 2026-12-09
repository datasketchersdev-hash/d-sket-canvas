import { useTranslation } from 'react-i18next';
import { Button } from '@d-sket/design-system';
import { PricingCard } from '@/components/shared/PricingCard';
import { BillingIntervalToggle } from '@/components/shared/BillingIntervalToggle';
import { PricingSkeletonGrid } from '@/components/shared/PricingCardSkeleton';
import { usePricingSection } from '@/hooks/usePricingSection';

export function PricingSection() {
  const { t } = useTranslation('landing');
  const vm = usePricingSection();

  return (
    <section ref={vm.pricingRef} className="py-24 px-6 bg-[var(--color-background)]">
      <div className="mx-auto max-w-5xl">
        <div className="mb-10 text-center">
          <h2 className="text-3xl font-bold text-[var(--color-text-primary)] [word-break:keep-all]">
            {t('pricing.title')}
          </h2>
          <p className="mt-3 text-[var(--color-text-secondary)]">
            {t('pricing.subtitle')}
          </p>
        </div>

        {/* Monthly / Yearly toggle */}
        <div className="mb-8 flex justify-center">
          <BillingIntervalToggle value={vm.billingInterval} onChange={vm.setBillingInterval} />
        </div>

        {/* Plan cards — section ref handles IntersectionObserver for both scroll reveal and pricing anchor */}
        <div>
          {vm.isLoading ? (
            <PricingSkeletonGrid count={3} />
          ) : vm.fetchError ? (
            <div className="flex flex-col items-center gap-4 py-12 text-[var(--color-text-secondary)]">
              <p>{t('pricing.loadError')}</p>
              <Button variant="primary" size="sm" onClick={vm.retry}>
                {t('common.retry')}
              </Button>
            </div>
          ) : (
            <div className="grid gap-6 sm:grid-cols-3">
              {vm.plans.map((plan, i) => (
                <PricingCard
                  key={plan.id}
                  plan={plan}
                  billingInterval={vm.billingInterval}
                  ctaHref="/auth/register"
                  visible={vm.visible}
                  animationDelay={vm.getPlanAnimationDelay(i)}
                />
              ))}
            </div>
          )}
        </div>
      </div>
    </section>
  );
}
