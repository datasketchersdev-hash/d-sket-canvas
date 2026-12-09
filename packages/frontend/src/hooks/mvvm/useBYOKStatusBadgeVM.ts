/**
 * BYOKStatusBadge ViewModel
 *
 * AI Keys 상태 + 플랜에 따라 3가지 배지 변형(connected/pro-limit/upgrade) 결정.
 * 두 스토어(ai/auth) + 외부 API(getAIKeys)를 모두 흡수.
 */
import { useQuery } from '@tanstack/react-query';

import { getAIKeys, type AIProvider } from '@/lib/api/aiKeys';
import { useCreditTier } from '@/store/aiStore';
import { useIsAuthenticated } from '@/store/authStore';

export type BYOKBadgeVariant = 'connected' | 'pro-limit' | 'upgrade' | null;

export interface UseBYOKStatusBadgeVMOptions {
  /** 특정 프로바이더 키 등록 여부만 확인. 없으면 any provider */
  provider?: AIProvider;
}

export interface UseBYOKStatusBadgeVMResult {
  variant: BYOKBadgeVariant;
  /** isLoading일 땐 컴포넌트가 null을 반환 (변형 결정 불가) */
  isLoading: boolean;
}

export function useBYOKStatusBadgeVM({
  provider,
}: UseBYOKStatusBadgeVMOptions = {}): UseBYOKStatusBadgeVMResult {
  const isAuthenticated = useIsAuthenticated();
  const { data: keys = [], isLoading } = useQuery({
    queryKey: ['ai-keys'],
    queryFn: getAIKeys,
    staleTime: 60_000,
    // BUG-AIKEYS-401: 인증 완료 전 호출 방지
    enabled: isAuthenticated,
  });
  const tier = useCreditTier();

  if (isLoading) return { variant: null, isLoading: true };

  const isConnected = provider
    ? keys.some((k) => k.provider === provider)
    : keys.length > 0;
  if (isConnected) return { variant: 'connected', isLoading: false };

  const isPro = tier?.name?.toLowerCase() !== 'free' && tier?.name != null;
  return { variant: isPro ? 'pro-limit' : 'upgrade', isLoading: false };
}
