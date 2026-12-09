/**
 * Toast Notification Store
 *
 * 토스트 큐 상태만 관리한다. 자동 해제(duration)는 렌더링 측의
 * Radix Toast.Root가 처리하고, 닫힘 시 onOpenChange(false) → removeToast로 정리된다.
 */

import { create } from 'zustand';

export type ToastType = 'success' | 'error' | 'warning' | 'info';

export interface ToastAction {
  label: string;
  onClick: () => void;
}

export interface Toast {
  id: string;
  type: ToastType;
  title: string;
  message?: string;
  duration?: number;
  /** #1023: optional inline action button (e.g. Undo) */
  action?: ToastAction;
}

interface ToastState {
  toasts: Toast[];
}

interface ToastActions {
  addToast: (toast: Omit<Toast, 'id'>) => string;
  removeToast: (id: string) => void;
  clearToasts: () => void;
}

let toastId = 0;

export const useToastStore = create<ToastState & ToastActions>()((set) => ({
  toasts: [],

  addToast: (toast) => {
    const id = `toast-${++toastId}`;
    const newToast: Toast = {
      ...toast,
      id,
      duration: toast.duration ?? 5000,
    };

    set((state) => ({
      toasts: [...state.toasts, newToast],
    }));

    return id;
  },

  removeToast: (id) => {
    set((state) => ({
      toasts: state.toasts.filter((t) => t.id !== id),
    }));
  },

  clearToasts: () => {
    set({ toasts: [] });
  },
}));

/**
 * Convenience functions for showing toasts
 */
export const toast = {
  success: (title: string, message?: string, action?: ToastAction) =>
    useToastStore.getState().addToast({ type: 'success', title, message, action }),

  error: (title: string, message?: string, action?: ToastAction) =>
    useToastStore.getState().addToast({ type: 'error', title, message, action }),

  warning: (title: string, message?: string, action?: ToastAction) =>
    useToastStore.getState().addToast({ type: 'warning', title, message, action }),

  info: (title: string, message?: string, action?: ToastAction) =>
    useToastStore.getState().addToast({ type: 'info', title, message, action }),
};

export default useToastStore;
