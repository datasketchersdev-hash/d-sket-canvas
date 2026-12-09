/**
 * useAiKeys — AI BYOK (Bring Your Own Key) 커스텀 훅
 * AI-BYOK-001: 등록된 AI API Key 조회 + 편의 메서드 제공
 */

import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { useIsAuthenticated } from '@/store/authStore';
import { queryKeys } from '@/lib/queryKeys';
import {
  getAIKeys,
  registerAIKey,
  deleteAIKey,
  type AIProvider,
  type AIKeyInfo,
  type RegisterAIKeyRequest,
} from '@/lib/api/aiKeys';

export interface UseAiKeysReturn {
  /** 등록된 키 목록 (마스킹) */
  keys: AIKeyInfo[];
  /** 로딩 중 여부 */
  isLoading: boolean;
  /** 특정 프로바이더 키 등록 여부 */
  hasKey: (provider: AIProvider) => boolean;
  /** 하나라도 키가 등록되어 있으면 true (BYOK 활성 여부) */
  isByokActive: boolean;
  /** 키 등록 mutation */
  registerKey: (data: RegisterAIKeyRequest) => Promise<AIKeyInfo>;
  /** 키 삭제 mutation */
  removeKey: (provider: AIProvider) => Promise<void>;
  /** 등록/삭제 처리 중 여부 */
  isMutating: boolean;
}

export function useAiKeys(): UseAiKeysReturn {
  const queryClient = useQueryClient();
  const isAuthenticated = useIsAuthenticated();

  const { data: keys = [], isLoading } = useQuery({
    queryKey: queryKeys.aiKeys.all(),
    queryFn: getAIKeys,
    staleTime: 60_000,
    // BUG-AIKEYS-401: 인증 완료 전 호출 방지
    enabled: isAuthenticated,
  });

  const registerMutation = useMutation({
    mutationFn: registerAIKey,
    onSuccess: () => queryClient.invalidateQueries({ queryKey: queryKeys.aiKeys.all() }),
  });

  const deleteMutation = useMutation({
    mutationFn: deleteAIKey,
    onSuccess: () => queryClient.invalidateQueries({ queryKey: queryKeys.aiKeys.all() }),
  });

  return {
    keys,
    isLoading,
    hasKey: (provider) => keys.some((k) => k.provider === provider),
    isByokActive: keys.length > 0,
    registerKey: (data) => registerMutation.mutateAsync(data),
    removeKey: (provider) => deleteMutation.mutateAsync(provider),
    isMutating: registerMutation.isPending || deleteMutation.isPending,
  };
}
