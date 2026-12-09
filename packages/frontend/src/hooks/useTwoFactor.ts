import { useCallback, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import * as authApi from '@/lib/api/auth';
import type { TotpSetupResponse } from '@/lib/api/auth';

export type TwoFactorStatus = 'loading' | 'disabled' | 'setup' | 'enabled' | 'unavailable';

export interface UseTwoFactorReturn {
  status: TwoFactorStatus;
  setupData: TotpSetupResponse | null;
  error: string | null;
  verifying: boolean;
  handleEnable: () => Promise<void>;
  handleVerify: (code: string) => Promise<boolean>;
  handleDisable: () => Promise<void>;
  clearError: () => void;
}

export function useTwoFactor(): UseTwoFactorReturn {
  const { t } = useTranslation('settings');
  const [status, setStatus] = useState<TwoFactorStatus>('loading');
  const [setupData, setSetupData] = useState<TotpSetupResponse | null>(null);
  const [error, setErrorState] = useState<string | null>(null);
  const [verifying, setVerifying] = useState(false);

  // Check 2FA status on mount
  useEffect(() => {
    let mounted = true;

    authApi
      .getTwoFactorStatus()
      .then((res) => {
        if (mounted) {
          setStatus(res.enabled ? 'enabled' : 'disabled');
        }
      })
      .catch(() => {
        if (mounted) {
          setStatus('unavailable');
        }
      });

    return () => {
      mounted = false;
    };
  }, []);

  const handleEnable = useCallback(async () => {
    setErrorState(null);
    try {
      const data = await authApi.setupTwoFactor();
      setSetupData(data);
      setStatus('setup');
    } catch (err) {
      console.error('2FA setup failed:', err);
      setErrorState(t('security.setupFailed'));
    }
  }, [t]);

  const handleVerify = useCallback(
    async (code: string) => {
      if (code.length !== 6) return false;

      setVerifying(true);
      setErrorState(null);
      try {
        await authApi.verifyTwoFactorCode(code);
        setStatus('enabled');
        setSetupData(null);
        return true;
      } catch (err) {
        console.error('2FA verification failed:', err);
        setErrorState(t('security.verifyFailed'));
        return false;
      } finally {
        setVerifying(false);
      }
    },
    [t],
  );

  const handleDisable = useCallback(async () => {
    setErrorState(null);
    try {
      await authApi.disableTwoFactor();
      setStatus('disabled');
      setSetupData(null);
    } catch (err) {
      console.error('2FA disable failed:', err);
      setErrorState(t('security.disableFailed'));
    }
  }, [t]);

  return {
    status,
    setupData,
    error,
    verifying,
    handleEnable,
    handleVerify,
    handleDisable,
    clearError: () => setErrorState(null),
  };
}
