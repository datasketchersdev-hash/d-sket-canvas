/**
 * usePlanLimits (#125)
 *
 * Fetches the current subscription and exposes per-feature limits.
 * Returns -1 for unlimited (Pro/Enterprise).
 * Gracefully returns Free defaults when unauthenticated or on error.
 */
import { useQuery } from '@tanstack/react-query';
import { subscriptionApi } from '@/lib/api';
import { queryKeys } from '@/lib/queryKeys';

const FREE_DEFAULTS = {
  maxCanvases: 10,
  maxMembers: 1,
  maxWorkspaces: 1,
} as const;

export interface PlanLimits {
  maxCanvases: number;      // -1 = unlimited
  maxMembers: number;
  maxWorkspaces: number;
  planType: 'free' | 'pro' | 'team' | 'enterprise';
  isPro: boolean;
}

export function usePlanLimits(): PlanLimits {
  const { data: subscription } = useQuery({
    queryKey: queryKeys.subscription.current(),
    queryFn: () => subscriptionApi.getCurrent(),
    staleTime: 10 * 60 * 1000, // 10 min — plan changes are infrequent
    gcTime: 30 * 60 * 1000,    // 30 min
    retry: false,
  });

  if (!subscription?.plan) {
    return { ...FREE_DEFAULTS, planType: 'free', isPro: false };
  }

  const { features, type } = subscription.plan;
  return {
    maxCanvases:    features.maxCanvasesPerWorkspace,
    maxMembers:     features.maxTeamMembers,
    maxWorkspaces:  features.maxWorkspaces,
    planType:       type,
    isPro:          type !== 'free',
  };
}

/** True when count has reached (or exceeded) the limit (ignores -1 = unlimited) */
export function isAtLimit(current: number, limit: number): boolean {
  return limit !== -1 && current >= limit;
}
