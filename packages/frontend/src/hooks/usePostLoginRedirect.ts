/**
 * usePostLoginRedirect — 로그인 성공 후 리다이렉트 처리 공통 훅 (#639)
 *
 * Login, Register, OAuthCallback에서 중복된 redirectPath 처리 패턴을 통합.
 *   const targetPath = redirectPath || '/';
 *   setRedirectPath(null);
 *   navigate(targetPath, { replace: true });
 *
 * @returns redirect — 호출 시 redirectPath(또는 '/')로 이동하고 redirectPath를 초기화
 */

import { useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuthStore } from '@/store/authStore';
import { safeAuthReturnPath } from './useAuthEntry';

export function usePostLoginRedirect() {
  const navigate = useNavigate();
  const redirectPath = useAuthStore((s) => s.redirectPath);
  const setRedirectPath = useAuthStore((s) => s.setRedirectPath);

  return useCallback(() => {
    const targetPath = safeAuthReturnPath(redirectPath) ?? '/';
    setRedirectPath(null);
    navigate(targetPath, { replace: true });
  }, [navigate, redirectPath, setRedirectPath]);
}
