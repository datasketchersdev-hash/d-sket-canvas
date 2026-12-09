/**
 * OfflineBanner — 네트워크 오프라인 감지 배너
 *
 * navigator.onLine + online/offline 이벤트로 연결 상태를 감지하고
 * 오프라인 시 상단 고정 배너를 표시합니다.
 * 연결 복원 시 자동으로 사라지고, 수동 닫기도 지원합니다.
 */

import { useState, useEffect, memo } from 'react';
import { WifiOff, Wifi } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { ToastCard } from '@d-sket/design-system';

// ── Component ─────────────────────────────────────────────────────────────────

export const OfflineBanner = memo(function OfflineBanner() {
  const { t } = useTranslation('common');
  const [isOnline, setIsOnline]       = useState(() => navigator.onLine);
  const [showRestored, setShowRestored] = useState(false);
  const [dismissed, setDismissed]     = useState(false);

  useEffect(() => {
    let restoredTimeout: ReturnType<typeof setTimeout> | undefined;

    const handleOnline = () => {
      setIsOnline(true);
      setDismissed(false);
      setShowRestored(true);
      clearTimeout(restoredTimeout);
      restoredTimeout = setTimeout(() => setShowRestored(false), 3000);
    };

    const handleOffline = () => {
      clearTimeout(restoredTimeout);
      setIsOnline(false);
      setShowRestored(false);
    };

    window.addEventListener('online',  handleOnline);
    window.addEventListener('offline', handleOffline);
    return () => {
      clearTimeout(restoredTimeout);
      window.removeEventListener('online',  handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, []);

  if (isOnline ? !showRestored : dismissed) return null;

  return (
    <div
      data-testid="offline-banner"
      className="pointer-events-none fixed inset-x-3 top-[max(0.75rem,env(safe-area-inset-top))] z-[200] mx-auto max-w-md"
    >
      <ToastCard
        title={t(isOnline ? 'offline.restored' : 'offline.disconnected')}
        role="status"
        leadingIcon={isOnline
          ? <Wifi className="size-4 text-[var(--color-text-secondary)]" />
          : <WifiOff className="size-4 text-warning-600 dark:text-warning-400" />}
        onClose={isOnline ? undefined : () => setDismissed(true)}
        closeLabel={t('offline.dismiss')}
        className={isOnline ? 'pointer-events-none' : undefined}
      />
    </div>
  );
});

export default OfflineBanner;
