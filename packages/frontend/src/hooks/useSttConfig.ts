/**
 * useSttConfig — STT 설정 React Query 훅
 * STT 서버 설정(wsUrl, provider 등)을 1시간 캐시로 조회한다.
 */

import { useQuery, useQueryClient } from '@tanstack/react-query';
import { fetchSttConfig, type SttConfig } from '@/lib/api/stt-config';

export const STT_CONFIG_QUERY_KEY = ['stt-config'] as const;

const STT_CONFIG_STALE_TIME_MS = 60 * 60 * 1000;    // 1 hour
const STT_CONFIG_GC_TIME_MS = 24 * 60 * 60 * 1000;  // 24 hours

export function useSttConfig() {
  return useQuery<SttConfig>({
    queryKey: STT_CONFIG_QUERY_KEY,
    queryFn: fetchSttConfig,
    staleTime: STT_CONFIG_STALE_TIME_MS,
    gcTime: STT_CONFIG_GC_TIME_MS,
    refetchOnWindowFocus: false,
    refetchOnMount: false,
  });
}

export function usePrefetchSttConfig() {
  const queryClient = useQueryClient();
  return () =>
    queryClient.prefetchQuery({
      queryKey: STT_CONFIG_QUERY_KEY,
      queryFn: fetchSttConfig,
      staleTime: STT_CONFIG_STALE_TIME_MS,
    });
}
