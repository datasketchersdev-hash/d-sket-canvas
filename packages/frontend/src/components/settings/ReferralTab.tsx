/**
 * ReferralTab — 레퍼럴 링크 공유 탭 (#136)
 * Settings.tsx 에서 분리 (#719)
 */

import { useState, useCallback } from 'react';
import { Gift, Copy, Check } from 'lucide-react';
import { useTranslation, Trans } from 'react-i18next';

import { Button } from '@d-sket/design-system';
import { useAuthVM } from '@/hooks/mvvm/useAuthVM';

/** navigator.clipboard 미지원 환경(HTTP, 권한 거부)에서 textarea execCommand 폴백 복사 */
async function copyToClipboard(text: string): Promise<void> {
  try {
    await navigator.clipboard.writeText(text);
  } catch {
    // fallback for HTTP or permission denied
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.style.cssText = 'position:fixed;top:-9999px;left:-9999px';
    document.body.appendChild(ta);
    ta.select();
    // eslint-disable-next-line deprecation/deprecation -- navigator.clipboard 미지원 환경(HTTP/permission denied)용 fallback
    const ok = document.execCommand('copy');
    document.body.removeChild(ta);
    if (!ok) throw new Error('Copy failed');
  }
}

export function ReferralTab() {
  const { t } = useTranslation('settings');
  const { user } = useAuthVM();
  const [isCopied, setIsCopied] = useState(false);
  const [copyError, setCopyError] = useState(false);

  // Generate referral link using user ID
  const referralLink = `${window.location.origin}/auth/register?ref=${user?.id || ''}`;

  const handleCopy = useCallback(async () => {
    setCopyError(false);
    try {
      await copyToClipboard(referralLink);
      setIsCopied(true);
      setTimeout(() => setIsCopied(false), 2000);
    } catch {
      setCopyError(true);
      setTimeout(() => setCopyError(false), 3000);
    }
  }, [referralLink]);

  return (
    <div className="flex flex-col gap-4 sm:gap-6 max-w-2xl">
      <section className="rounded-2xl border border-[var(--glass-border)] bg-[var(--glass-bg-panel)] backdrop-blur-xl shadow-xl p-4 sm:p-6">
        <div className="flex items-center gap-3 mb-4">
          <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-primary-100 dark:bg-primary-900">
            <Gift className="h-5 w-5 text-primary-500" />
          </div>
          <div>
            <h2 className="text-lg font-semibold text-[var(--color-text-primary)]">
              {t('referral.title')}
            </h2>
            <p className="text-sm text-[var(--color-text-secondary)]">
              {t('referral.description')}
            </p>
          </div>
        </div>

        {/* Referral link copy */}
        <div className="mt-4">
          <label className="block text-sm font-medium text-[var(--color-text-secondary)] mb-1.5">
            {t('referral.myLink')}
          </label>
          <div className="flex gap-2">
            <input
              type="text"
              readOnly
              value={referralLink}
              aria-label={t('referral.myLink')}
              className="flex-1 rounded-lg border border-[var(--color-border)] bg-[var(--color-input-bg)] px-3 py-2 text-sm text-[var(--color-text-primary)] outline-none"
            />
            <Button onClick={handleCopy} variant="outline">
              {isCopied ? (
                <>
                  <Check className="h-4 w-4 text-success-500" />
                  {t('referral.copied')}
                </>
              ) : (
                <>
                  <Copy className="h-4 w-4" />
                  {t('referral.copy')}
                </>
              )}
            </Button>
          </div>
          {copyError && (
            <p className="mt-1.5 text-xs text-error-500" role="alert">
              {t('referral.copyFailed', '복사에 실패했습니다. 직접 선택하여 복사해 주세요.')}
            </p>
          )}
        </div>

        {/* How it works */}
        <div className="mt-6 rounded-lg bg-[var(--color-surface-2)] p-4">
          <h3 className="text-sm font-semibold text-[var(--color-text-primary)] mb-3">
            {t('referral.howItWorks')}
          </h3>
          <ol className="space-y-2 text-sm text-[var(--color-text-secondary)]">
            <li className="flex items-start gap-2">
              <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-primary-100 text-xs font-bold text-primary-600 dark:bg-primary-900 dark:text-primary-400">
                1
              </span>
              {t('referral.step1')}
            </li>
            <li className="flex items-start gap-2">
              <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-primary-100 text-xs font-bold text-primary-600 dark:bg-primary-900 dark:text-primary-400">
                2
              </span>
              {t('referral.step2')}
            </li>
            <li className="flex items-start gap-2">
              <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-primary-100 text-xs font-bold text-primary-600 dark:bg-primary-900 dark:text-primary-400">
                3
              </span>
              <Trans
                i18nKey="referral.step3"
                ns="settings"
                components={{ bold: <strong className="text-[var(--color-text-primary)]" /> }}
              />
            </li>
          </ol>
        </div>
      </section>
    </div>
  );
}
