/**
 * useUsageDashboard (#924)
 *
 * React Query based hook for real-time usage dashboard data.
 * - Auto-refresh every 30 seconds (configurable)
 * - Window focus refetch
 * - Exposes invalidate function for post-AI-generation refresh
 */
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useCallback } from 'react';
import { subscriptionApi, paymentApi } from '@/lib/api';
import type { SubscriptionWithUsage, BillingSummary } from '@/lib/api';
import { queryKeys } from '@/lib/queryKeys';

const REFETCH_INTERVAL = 30_000; // 30 seconds

export function useUsageDashboard() {
  const queryClient = useQueryClient();

  const {
    data: subscription,
    isLoading: isLoadingSub,
    error: subError,
  } = useQuery({
    queryKey: queryKeys.subscription.usage(),
    queryFn: () => subscriptionApi.getWithUsage(),
    refetchInterval: REFETCH_INTERVAL,
    refetchOnWindowFocus: true,
    staleTime: 10_000,
  });

  const {
    data: billingSummary,
    isLoading: isLoadingBilling,
    error: billingError,
  } = useQuery({
    queryKey: queryKeys.billing.summary(),
    queryFn: () => paymentApi.getBillingSummary(),
    refetchInterval: REFETCH_INTERVAL,
    refetchOnWindowFocus: true,
    staleTime: 10_000,
  });

  const invalidate = useCallback(() => {
    queryClient.invalidateQueries({ queryKey: queryKeys.subscription.usage() });
    queryClient.invalidateQueries({ queryKey: queryKeys.billing.summary() });
  }, [queryClient]);

  return {
    subscription: subscription as SubscriptionWithUsage | null,
    billingSummary: billingSummary as BillingSummary | null,
    isLoading: isLoadingSub || isLoadingBilling,
    error: subError || billingError ? String(subError || billingError) : null,
    invalidate,
  };
}
