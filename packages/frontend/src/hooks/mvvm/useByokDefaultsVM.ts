/**
 * BYOK Defaults ViewModel
 *
 * AIKeysSection 안의 DefaultAISettings 서브컴포넌트가 사용.
 * AI store(byok provider/model 기본값 + setter) 결합을 흡수.
 */
import { useCallback, useState } from 'react';

import { useAIStore, useDefaultByokProvider, useDefaultByokModel } from '@/store/aiStore';
import {
  PROVIDER_MODELS,
  type AIProvider as ProviderModelAIProvider,
} from '@/lib/ai/providerModels';
import type { AIProvider } from '@/lib/api/aiKeys';

export interface UseByokDefaultsVMOptions {
  registeredProviders: AIProvider[];
}

export interface UseByokDefaultsVMResult {
  // UI 상태 (저장 전 로컬)
  localProvider: string;
  localModel: string;
  saved: boolean;
  modelsForProvider: ReturnType<typeof PROVIDER_MODELS extends Record<string, infer V> ? () => V : never>;
  // 핸들러
  handleProviderChange: (provider: string) => void;
  setLocalModel: (model: string) => void;
  handleSave: () => void;
}

export function useByokDefaultsVM({
  registeredProviders,
}: UseByokDefaultsVMOptions): UseByokDefaultsVMResult {
  const defaultProvider = useDefaultByokProvider();
  const defaultModel = useDefaultByokModel();
  const { setDefaultByok } = useAIStore();

  // 현재 등록된 provider 중 default가 있으면 그것, 없으면 첫 번째
  const initialProvider =
    defaultProvider && registeredProviders.includes(defaultProvider as AIProvider)
      ? defaultProvider
      : registeredProviders[0] ?? '';

  const [localProvider, setLocalProvider] = useState<string>(initialProvider);
  const [localModel, setLocalModel] = useState<string>(defaultModel ?? '');
  const [saved, setSaved] = useState(false);

  const modelsForProvider = localProvider
    ? (PROVIDER_MODELS[localProvider as ProviderModelAIProvider] ?? [])
    : [];

  const handleProviderChange = useCallback((provider: string) => {
    setLocalProvider(provider);
    // 프로바이더 변경 시 첫 번째 모델로 초기화
    const firstModel = PROVIDER_MODELS[provider as ProviderModelAIProvider]?.[0]?.id ?? '';
    setLocalModel(firstModel);
  }, []);

  const handleSave = useCallback(() => {
    setDefaultByok(localProvider || null, localModel || null);
    setSaved(true);
    setTimeout(() => setSaved(false), 3000);
  }, [setDefaultByok, localProvider, localModel]);

  return {
    localProvider,
    localModel,
    saved,
    modelsForProvider,
    handleProviderChange,
    setLocalModel,
    handleSave,
  };
}
