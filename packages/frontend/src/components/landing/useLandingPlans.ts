import { useState, useEffect, useCallback } from 'react';
import { subscriptionApi, type PlansListResponse, type SubscriptionPlan, type BillingInterval } from '@/lib/api';
import { logger } from '@/lib/logger';

export interface UseLandingPlansResult {
  plans: SubscriptionPlan[];
  paymentsEnabled: boolean | undefined;
  betaAccess: PlansListResponse['betaAccess'];
  isLoading: boolean;
  fetchError: boolean;
  billingInterval: BillingInterval;
  setBillingInterval: (interval: BillingInterval) => void;
  retry: () => void;
}

export function useLandingPlans(): UseLandingPlansResult {
  const [catalog, setCatalog] = useState<PlansListResponse>();
  const [isLoading, setIsLoading] = useState(true);
  const [fetchError, setFetchError] = useState(false);
  const [billingInterval, setBillingInterval] = useState<BillingInterval>('monthly');
  const [attempt, setAttempt] = useState(0);
  const retry = useCallback(() => setAttempt(previous => previous + 1), []);

  useEffect(() => {
    const controller = new AbortController();
    setIsLoading(true);
    setFetchError(false);
    subscriptionApi.getPlans(controller.signal)
      .then((res) => { if (!controller.signal.aborted) setCatalog(res); })
      .catch((err) => {
        if (controller.signal.aborted) return;
        logger.error('[PricingSection] Failed to load plans:', err);
        setFetchError(true);
      })
      .finally(() => { if (!controller.signal.aborted) setIsLoading(false); });
    return () => { controller.abort(); };
  }, [attempt]);

  return {
    plans: catalog?.plans ?? [],
    paymentsEnabled: catalog?.paymentsEnabled,
    betaAccess: catalog?.betaAccess,
    isLoading, fetchError, billingInterval, setBillingInterval, retry,
  };
}
