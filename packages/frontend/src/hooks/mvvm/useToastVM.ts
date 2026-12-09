import { useCallback } from 'react';
import { toast as imperativeToast, useToastStore, type Toast, type ToastType } from '@/store/toastStore';

/**
 * 비훅 컨텍스트(서비스/handler)에서 토스트를 띄우기 위한 imperative API.
 * React 컴포넌트 안에서는 useToastVM().showSuccess 등을 사용한다.
 */
export const toast = imperativeToast;

/**
 * useToastVM — toastStore를 컴포넌트(View)에서 사용하기 위한 단일 진입점.
 *
 * MVVM 정책상 컴포넌트는 store를 직접 import하지 않는다(@/store/toastStore).
 * 이 훅이 토스트 표시/제거를 위한 helper와 atomic state를 함께 노출한다.
 *
 * Plan-10 (2026-05-10): toastStore 직접 import 컴포넌트 1차 변환 대상.
 */
export function useToastVM() {
  const toasts = useToastStore((s) => s.toasts);
  const addToast = useToastStore((s) => s.addToast);
  const removeToast = useToastStore((s) => s.removeToast);
  const clearToasts = useToastStore((s) => s.clearToasts);

  const showSuccess = useCallback(
    (title: string, message?: string, options?: Partial<Omit<Toast, 'id' | 'type' | 'title' | 'message'>>) =>
      addToast({ type: 'success', title, message, ...options }),
    [addToast],
  );
  const showError = useCallback(
    (title: string, message?: string, options?: Partial<Omit<Toast, 'id' | 'type' | 'title' | 'message'>>) =>
      addToast({ type: 'error', title, message, ...options }),
    [addToast],
  );
  const showWarning = useCallback(
    (title: string, message?: string, options?: Partial<Omit<Toast, 'id' | 'type' | 'title' | 'message'>>) =>
      addToast({ type: 'warning', title, message, ...options }),
    [addToast],
  );
  const showInfo = useCallback(
    (title: string, message?: string, options?: Partial<Omit<Toast, 'id' | 'type' | 'title' | 'message'>>) =>
      addToast({ type: 'info', title, message, ...options }),
    [addToast],
  );

  return {
    toasts,
    addToast,
    removeToast,
    clearToasts,
    showSuccess,
    showError,
    showWarning,
    showInfo,
  };
}

export type { Toast, ToastType };
