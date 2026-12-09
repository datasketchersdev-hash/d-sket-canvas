import { useState, useCallback } from 'react';
import { useTranslation } from 'react-i18next';

const STORAGE_KEY = 'mobile-gesture-onboarded';

export function useMobileGestureOnboarding(onDismiss: () => void) {
  const { t } = useTranslation('canvas');

  const [seen] = useState(() => {
    try {
      return localStorage.getItem(STORAGE_KEY) === 'true';
    } catch {
      return false;
    }
  });

  const handleDismiss = useCallback(() => {
    try {
      localStorage.setItem(STORAGE_KEY, 'true');
    } catch {
      // localStorage 사용 불가 시 무시
    }
    onDismiss();
  }, [onDismiss]);

  return { seen, handleDismiss, t };
}
