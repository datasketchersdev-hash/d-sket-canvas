import { useAuthStore } from '@/store/authStore';

/**
 * useAuthVM — authStore의 상태/액션을 컴포넌트(View)에서 사용하기 위한 단일 진입점.
 *
 * MVVM 정책상 컴포넌트는 store를 직접 import하지 않는다(@/store/authStore).
 * 이 훅을 통해 atomic state + actions를 묶어 노출한다.
 *
 * Plan-10 (2026-05-10): authStore 직접 import 8개 컴포넌트 1차 변환 대상.
 */
export function useAuthVM() {
  const user = useAuthStore((s) => s.user);
  const isAuthenticated = useAuthStore((s) => s.isAuthenticated);
  const isLoading = useAuthStore((s) => s.isLoading);
  const isInitialized = useAuthStore((s) => s.isInitialized);
  const error = useAuthStore((s) => s.error);
  const backendUnavailable = useAuthStore((s) => s.backendUnavailable);
  const redirectPath = useAuthStore((s) => s.redirectPath);

  const login = useAuthStore((s) => s.login);
  const loginWithGoogle = useAuthStore((s) => s.loginWithGoogle);
  const register = useAuthStore((s) => s.register);
  const logout = useAuthStore((s) => s.logout);
  const initialize = useAuthStore((s) => s.initialize);
  const setUser = useAuthStore((s) => s.setUser);
  const setRedirectPath = useAuthStore((s) => s.setRedirectPath);
  const clearError = useAuthStore((s) => s.clearError);

  return {
    user,
    isAuthenticated,
    isLoading,
    isInitialized,
    error,
    backendUnavailable,
    redirectPath,
    login,
    loginWithGoogle,
    register,
    logout,
    initialize,
    setUser,
    setRedirectPath,
    clearError,
  };
}
