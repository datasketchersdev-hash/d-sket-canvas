/**
 * PricingPlans Component
 * Displays subscription plans with comparison and selection.
 * Now delegates card rendering to the shared PricingCard component.
 */

import { memo, useState, useCallback, useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import { AlertTriangle } from 'lucide-react';
import { cn } from '@/lib/utils';
import {
  subscriptionApi,
  type SubscriptionPlan,
  type Subscription,
  type BillingInterval,
} from '@/lib/api';
import { logger } from '@/lib/logger';
import { PricingCard } from '@/components/shared/PricingCard';
import { BillingIntervalToggle } from '@/components/shared/BillingIntervalToggle';
import { PricingSkeletonGrid } from '@/components/shared/PricingCardSkeleton';
import { CreditExplainer } from './CreditExplainer';

export interface PricingPlansProps {
  className?: string;
  currentSubscription?: Subscription | null;
  onSelectPlan?: (plan: SubscriptionPlan, interval: BillingInterval) => void;
  showCurrentBadge?: boolean;
}

export const PricingPlans = memo(function PricingPlans({
  className,
  currentSubscription,
  onSelectPlan,
  showCurrentBadge = true,
}: PricingPlansProps) {
  const { t } = useTranslation('billing');
  const [plans, setPlans] = useState<SubscriptionPlan[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState(false);
  const [billingInterval, setBillingInterval] = useState<BillingInterval>('monthly');
  const [selectedPlan, setSelectedPlan] = useState<string | null>(null);

  useEffect(() => {
    async function fetchPlans() {
      try {
        setLoadError(false);
        const response = await subscriptionApi.getPlans();
        setPlans(response.plans);
      } catch (error) {
        logger.error('Failed to fetch plans:', error);
        setLoadError(true);
      } finally {
        setIsLoading(false);
      }
    }
    fetchPlans();
  }, []);

  const handleSelectPlan = useCallback(
    (plan: SubscriptionPlan) => {
      setSelectedPlan(plan.id);
      onSelectPlan?.(plan, billingInterval);
    },
    [billingInterval, onSelectPlan]
  );

  const isCurrentPlan = useCallback(
    (plan: SubscriptionPlan) => currentSubscription?.plan?.type === plan.type,
    [currentSubscription]
  );

  if (isLoading) {
    return (
      <div className={cn('w-full', className)}>
        <div className="mb-8 flex justify-center">
          <div className="h-11 w-64 animate-pulse rounded-xl bg-[var(--color-border)]" />
        </div>
        <PricingSkeletonGrid />
      </div>
    );
  }

  if (loadError) {
    return (
      <div className={cn('flex flex-col items-center justify-center py-12 gap-3 w-full', className)}>
        <AlertTriangle className="h-10 w-10 text-error-500" aria-hidden="true" />
        <p className="text-sm font-medium text-[var(--color-text-primary)]">
          {t('plans.loadError')}
        </p>
        <p className="text-xs text-[var(--color-text-secondary)]">
          {t('plans.loadErrorDesc')}
        </p>
      </div>
    );
  }

  return (
    <div className={cn('w-full', className)}>
      {/* Billing interval toggle */}
      <div className="mb-8 flex justify-center">
        <BillingIntervalToggle value={billingInterval} onChange={setBillingInterval} />
      </div>

      {/* Plans grid */}
      <div className="grid gap-6 md:grid-cols-3">
        {plans.map((plan) => (
          <PricingCard
            key={plan.id}
            plan={plan}
            billingInterval={billingInterval}
            isSelected={selectedPlan === plan.id}
            isCurrentPlan={isCurrentPlan(plan)}
            showCurrentBadge={showCurrentBadge}
            onSelect={handleSelectPlan}
          />
        ))}
      </div>

      {/* Feature comparison note */}
      <p className="mt-8 text-center text-sm text-[var(--color-text-tertiary)]">
        {t('plans.allPlansInclude')}
      </p>

      {/* Credit explainer */}
      <CreditExplainer className="mt-8" />
    </div>
  );
});

export default PricingPlans;
