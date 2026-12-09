/**
 * useBackendRetry — 백엔드 재연결 감지 + 자동 재시도
 *
 * backendUnavailable 상태일 때 주기적으로 checkAuth를 호출하고,
 * 복구 전환(unavailable → available) 시 토스트 알림을 표시합니다.
 *
 * @see #635: Login.tsx에서 추출
 */

import { useEffect, useRef } from 'react';
import { useTranslation } from 'react-i18next';

import { useAuthStore } from '@/store/authStore';
import { toast } from '@/store/toastStore';

/** Interval (ms) for auto-retry when backend is unavailable */
const BACKEND_RETRY_INTERVAL_MS = 5000;

export function useBackendRetry() {
  const { t } = useTranslation('auth');
  const { backendUnavailable, checkAuth, isLoading } = useAuthStore();
  const retryIntervalRef = useRef<ReturnType<typeof setInterval> | null>(null);
  // #319: Track previous backendUnavailable to detect recovery transition
  const prevBackendUnavailableRef = useRef(backendUnavailable);

  // #319: Notify on backend reconnection success
  useEffect(() => {
    if (prevBackendUnavailableRef.current && !backendUnavailable) {
      toast.success(t('login.backendReconnected'));
    }
    prevBackendUnavailableRef.current = backendUnavailable;
  }, [backendUnavailable, t]);

  // Auto-retry checkAuth when backend is unavailable
  useEffect(() => {
    if (!backendUnavailable || isLoading) return;

    retryIntervalRef.current = setInterval(() => {
      checkAuth();
    }, BACKEND_RETRY_INTERVAL_MS);

    return () => {
      if (retryIntervalRef.current) {
        clearInterval(retryIntervalRef.current);
        retryIntervalRef.current = null;
      }
    };
  }, [backendUnavailable, isLoading, checkAuth]);

  return { backendUnavailable };
}
