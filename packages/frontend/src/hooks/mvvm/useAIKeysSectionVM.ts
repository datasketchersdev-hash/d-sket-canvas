/**
 * AIKeysSection ViewModel (메인 섹션)
 *
 * authStore + settingsStore 단순 결합 흡수.
 * isDark 계산도 system theme 감지 포함하여 한 곳에서 처리.
 */
import { useIsAuthenticated } from '@/store/authStore';
import { useTheme } from '@/store/settingsStore';

export interface UseAIKeysSectionVMResult {
  isAuthenticated: boolean;
  isDark: boolean;
}

export function useAIKeysSectionVM(): UseAIKeysSectionVMResult {
  const isAuthenticated = useIsAuthenticated();
  const theme = useTheme();
  const isDark =
    theme === 'dark' ||
    (theme === 'system' &&
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-color-scheme: dark)').matches);
  return { isAuthenticated, isDark };
}
