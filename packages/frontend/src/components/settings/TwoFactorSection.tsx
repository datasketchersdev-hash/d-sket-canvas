/**
 * TwoFactorSection — 2FA TOTP setup UI (#1021)
 *
 * Renders enable/disable toggle for TOTP-based 2FA.
 * When enabling: shows QR code (via qrcode data URL) + manual entry key + verification input.
 * When BE endpoints are not available, shows "coming soon" state gracefully.
 */

import { useState, useCallback } from 'react';
import { useTranslation } from 'react-i18next';
import { Shield, ShieldCheck, Loader2, Copy, Check } from 'lucide-react';
import { Button } from '@d-sket/design-system';
import { useTwoFactor } from '@/hooks/useTwoFactor';

export function TwoFactorSection() {
  const { t } = useTranslation('settings');
  const [verifyCode, setVerifyCode] = useState('');
  const [copied, setCopied] = useState(false);
  const {
    status,
    setupData,
    error,
    verifying,
    handleEnable,
    handleVerify,
    handleDisable,
  } = useTwoFactor();

  const handleEnableClick = useCallback(async () => {
    await handleEnable();
  }, [handleEnable]);

  const handleVerifyClick = useCallback(async () => {
    if (await handleVerify(verifyCode)) {
      setVerifyCode('');
    }
  }, [handleVerify, verifyCode]);

  const handleDisableClick = useCallback(async () => {
    await handleDisable();
  }, [handleDisable]);

  const copySecret = useCallback(() => {
    if (!setupData?.secret) return;
    navigator.clipboard.writeText(setupData.secret);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  }, [setupData]);

  if (status === 'loading') {
    return (
      <section className="rounded-2xl border border-[var(--color-border)] bg-[var(--color-surface)] p-4 sm:p-6">
        <div className="flex items-center gap-2">
          <Loader2 className="h-4 w-4 animate-spin text-[var(--color-text-tertiary)]" />
          <span className="text-sm text-[var(--color-text-tertiary)]">{t('common:loading')}</span>
        </div>
      </section>
    );
  }

  if (status === 'unavailable') {
    return (
      <section className="rounded-2xl border border-[var(--color-border)] bg-[var(--color-surface)] p-4 sm:p-6">
        <div className="flex items-center gap-2 mb-1">
          <Shield className="h-5 w-5 text-[var(--color-text-secondary)]" />
          <h2 className="text-lg font-semibold text-[var(--color-text-primary)]">
            {t('security.twoFactor')}
          </h2>
        </div>
        <p className="text-sm text-[var(--color-text-tertiary)]">
          {t(
            'security.comingSoon',
            'Coming soon — 2FA support will be available in a future update.',
          )}
        </p>
      </section>
    );
  }

  return (
    <section className="rounded-2xl border border-[var(--color-border)] bg-[var(--color-surface)] p-4 sm:p-6">
      <div className="flex items-center gap-2 mb-1">
        {status === 'enabled' ? (
          <ShieldCheck className="h-5 w-5 text-success-500" />
        ) : (
          <Shield className="h-5 w-5 text-[var(--color-text-secondary)]" />
        )}
        <h2 className="text-lg font-semibold text-[var(--color-text-primary)]">
          {t('security.twoFactor')}
        </h2>
      </div>
      <p className="text-sm text-[var(--color-text-secondary)] mb-4">
        {t('security.twoFactorDesc')}
      </p>

      {error && (
        <p className="text-xs text-red-500 mb-3" role="alert">
          {error}
        </p>
      )}

      {/* Enabled state */}
      {status === 'enabled' && (
        <div className="flex items-center justify-between">
          <span className="text-sm text-success-600 dark:text-success-400 font-medium">
            {t('security.enabled', '2FA is enabled')}
          </span>
          <Button variant="outline" size="sm" onClick={handleDisableClick}>
            {t('security.disable', 'Disable 2FA')}
          </Button>
        </div>
      )}

      {/* Disabled state */}
      {status === 'disabled' && (
        <Button variant="primary" size="sm" onClick={handleEnableClick}>
          <Shield className="h-4 w-4 mr-2" />
          {t('security.enable', 'Enable 2FA')}
        </Button>
      )}

      {/* Setup state — QR code + verification */}
      {status === 'setup' && setupData && (
        <div className="space-y-4">
          <div className="flex flex-col items-center gap-3 p-4 rounded-xl bg-[var(--color-background)] border border-[var(--color-border)]">
            <p className="text-sm text-center text-[var(--color-text-secondary)]">
              {t('security.scanQr', 'Scan this QR code with your authenticator app')}
            </p>
            <img
              src={setupData.qrCodeDataUrl}
              alt="TOTP QR Code"
              className="w-48 h-48 rounded-lg"
            />
            <div className="flex items-center gap-2 w-full max-w-xs">
              <code className="flex-1 text-xs font-mono bg-[var(--color-background-secondary)] rounded px-2 py-1.5 truncate">
                {setupData.secret}
              </code>
              <Button variant="ghost" size="icon-sm" onClick={copySecret}>
                {copied ? <Check className="h-3.5 w-3.5 text-success-500" /> : <Copy className="h-3.5 w-3.5" />}
              </Button>
            </div>
          </div>

          <div className="space-y-2">
            <label htmlFor="totp-verify" className="text-sm font-medium text-[var(--color-text-primary)]">
              {t('security.enterCode', 'Enter 6-digit code from your app')}
            </label>
            <div className="flex gap-2">
              <input
                id="totp-verify"
                type="text"
                inputMode="numeric"
                pattern="[0-9]*"
                maxLength={6}
                value={verifyCode}
                onChange={(e) => setVerifyCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                onKeyDown={(e) => e.key === 'Enter' && handleVerifyClick()}
                placeholder="000000"
                className="w-32 rounded-lg border border-[var(--color-border)] bg-[var(--color-background)] px-3 py-2 text-center text-lg font-mono tracking-[0.5em] focus:outline-none focus:border-[var(--color-border-strong)]"
              />
              <Button
                variant="primary"
                size="sm"
                onClick={handleVerifyClick}
                disabled={verifyCode.length !== 6 || verifying}
                isLoading={verifying}
              >
                {t('security.verify', 'Verify')}
              </Button>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
