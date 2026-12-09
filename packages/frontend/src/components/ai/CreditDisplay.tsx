/**
 * Credit Display Component
 * Shows user's credit balance and usage information
 */

import * as React from 'react';
import { useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { Coins, AlertTriangle, TrendingUp, Key } from 'lucide-react';

import { cn } from '@/lib/utils';
import { Button } from '@d-sket/design-system';
import { useAIResourceVM } from '@/hooks/mvvm/useAIResourceVM';

interface CreditDisplayProps {
  compact?: boolean;
  showUsage?: boolean;
  className?: string;
  /** BYOK 활성 여부 — 활성 시 크레딧 대신 무제한(∞) 표시 */
  byok?: { active: boolean };
}

/**
 * CreditDisplay - Show user's credit balance
 */
function CreditDisplay({
  compact = false,
  showUsage = false,
  className,
  byok,
}: CreditDisplayProps) {
  const { t } = useTranslation('common');
  const navigate = useNavigate();
  const {
    creditBalance: balance,
    creditBalanceData: creditData,
    isLowBalance,
    creditTier: tier,
    isLoadingBalance,
    fetchBalance,
  } = useAIResourceVM();

  const isByokActive = byok?.active === true;

  // Use backend isLowBalance flag, or fallback to local calculation
  const isLowCredit = !isByokActive && (isLowBalance || balance < (creditData?.lowBalanceThreshold ?? 50));
  const isCriticalCredit = !isByokActive && balance < 10;

  React.useEffect(() => {
    fetchBalance();
  }, [fetchBalance]);

  if (compact) {
    // BYOK 활성: Key 아이콘 + ∞ (amber 계열)
    if (isByokActive) {
      return (
        <div
          className={cn(
            'flex items-center gap-1.5 rounded-md px-2 py-1',
            'bg-amber-50 text-amber-600 dark:bg-amber-950 dark:text-amber-400',
            className,
          )}
          title="BYOK active — unlimited generation"
        >
          <Key className="h-4 w-4" />
          <span className="text-sm font-medium">&infin;</span>
        </div>
      );
    }

    return (
      <div
        className={cn(
          'flex items-center gap-1.5 rounded-md px-2 py-1',
          isLowCredit
            ? 'bg-warning-50 text-warning-700 dark:bg-warning-950 dark:text-warning-400'
            : 'bg-[var(--color-surface)] text-[var(--color-text-secondary)]',
          className
        )}
      >
        <Coins className="h-4 w-4" />
        {isLoadingBalance ? (
          <span className="text-sm">...</span>
        ) : (
          <span className="text-sm font-medium">{balance.toLocaleString()}</span>
        )}
        {isLowCredit && !compact && (
          <AlertTriangle className="h-3.5 w-3.5" />
        )}
      </div>
    );
  }

  return (
    <div
      className={cn(
        'rounded-lg border p-4',
        isCriticalCredit
          ? 'border-error-200 bg-error-50 dark:border-error-800 dark:bg-error-950'
          : isLowCredit
          ? 'border-warning-200 bg-warning-50 dark:border-warning-800 dark:bg-warning-950'
          : 'border-[var(--color-border)] bg-[var(--color-surface)]',
        className
      )}
    >
      <div className="flex items-start justify-between">
        <div className="flex items-center gap-3">
          <div
            className={cn(
              'flex h-10 w-10 items-center justify-center rounded-full',
              isCriticalCredit
                ? 'bg-error-100 text-error-600 dark:bg-error-900 dark:text-error-400'
                : isLowCredit
                ? 'bg-warning-100 text-warning-600 dark:bg-warning-900 dark:text-warning-400'
                : 'bg-primary-100 text-primary-600 dark:bg-primary-900 dark:text-primary-400'
            )}
          >
            <Coins className="h-5 w-5" />
          </div>
          <div>
            <p className="text-sm text-[var(--color-text-secondary)]">{t('creditDisplay.availableCredits')}</p>
            {isLoadingBalance ? (
              <div className="h-7 w-20 animate-pulse rounded bg-[var(--color-hover)]" />
            ) : (
              <p className="text-2xl font-bold text-[var(--color-text-primary)]">
                {balance.toLocaleString()}
              </p>
            )}
          </div>
        </div>

        {/* Tier info */}
        {tier && (
          <div className="text-right">
            <p className="text-xs text-[var(--color-text-tertiary)]">{tier.name.charAt(0).toUpperCase() + tier.name.slice(1)} Tier</p>
            <p className="text-sm font-medium text-[var(--color-text-secondary)]">
              {tier.remainingThisMonth.toLocaleString()} / {tier.monthlyLimit.toLocaleString()}
            </p>
          </div>
        )}
      </div>

      {/* Low credit warning */}
      {isLowCredit && (
        <div
          className={cn(
            'mt-3 flex items-center gap-2 rounded-md px-3 py-2',
            isCriticalCredit
              ? 'bg-error-100 text-error-700 dark:bg-error-900 dark:text-error-300'
              : 'bg-warning-100 text-warning-700 dark:bg-warning-900 dark:text-warning-300'
          )}
        >
          <AlertTriangle className="h-4 w-4 flex-shrink-0" />
          <p className="text-sm">
            {isCriticalCredit
              ? t('creditDisplay.criticalWarning')
              : t('creditDisplay.lowWarning')}
          </p>
        </div>
      )}

      {/* Usage info */}
      {showUsage && creditData && (
        <div className="mt-4 border-t border-[var(--color-border)] pt-4">
          <div className="flex items-center gap-2 text-sm text-[var(--color-text-secondary)]">
            <TrendingUp className="h-4 w-4" />
            <span>{t('creditDisplay.breakdown')}</span>
          </div>
          <div className="mt-2 space-y-1 text-xs text-[var(--color-text-tertiary)]">
            <div className="flex justify-between">
              <span>{t('creditDisplay.subscription')}</span>
              <span>{creditData.summary.fromSubscription.toLocaleString()}</span>
            </div>
            <div className="flex justify-between">
              <span>{t('creditDisplay.purchased')}</span>
              <span>{creditData.summary.purchased.toLocaleString()}</span>
            </div>
            {creditData.summary.bonus > 0 && (
              <div className="flex justify-between">
                <span>{t('creditDisplay.bonus')}</span>
                <span>{creditData.summary.bonus.toLocaleString()}</span>
              </div>
            )}
            {creditData.expiringCredits && creditData.expiringCredits > 0 && (
              <div className="flex justify-between text-warning-500">
                <span>{t('creditDisplay.expiringSoon')}</span>
                <span>{creditData.expiringCredits.toLocaleString()}</span>
              </div>
            )}
          </div>
          {tier && (
            <div className="mt-2 text-xs text-[var(--color-text-tertiary)]">
              <div className="flex justify-between">
                <span>{t('creditDisplay.thisMonth')}</span>
                <span>{t('creditDisplay.usedOf', { used: tier.usedThisMonth.toLocaleString(), limit: tier.monthlyLimit.toLocaleString() })}</span>
              </div>
            </div>
          )}
        </div>
      )}

      {/* Purchase link */}
      <div className="mt-4">
        <Button
          variant={isCriticalCredit ? 'primary' : 'outline'}
          size="sm"
          className="w-full"
          onClick={() => navigate('/billing?tab=credits')}
        >
          {t('creditDisplay.getMoreCredits')}
        </Button>
      </div>
    </div>
  );
}

export default React.memo(CreditDisplay);

/**
 * Credit estimate display for generation dialog
 */
interface CreditEstimateProps {
  estimated: number;
  balance: number;
  className?: string;
}

export function CreditEstimate({ estimated, balance, className }: CreditEstimateProps) {
  const safeEstimated = estimated ?? 0;
  const safeBalance = balance ?? 0;
  const hasEnoughCredits = safeBalance >= safeEstimated;

  return (
    <div
      className={cn(
        'flex items-center justify-between rounded-md border px-3 py-2',
        hasEnoughCredits
          ? 'border-[var(--color-border)] bg-[var(--color-surface)]'
          : 'border-error-200 bg-error-50 dark:border-error-800 dark:bg-error-950',
        className
      )}
    >
      <div className="flex items-center gap-2">
        <Coins className="h-4 w-4 text-[var(--color-text-tertiary)]" />
        <span className="text-sm text-[var(--color-text-secondary)]">Estimated cost:</span>
        <span className="font-medium text-[var(--color-text-primary)]">
          {safeEstimated.toLocaleString()} credits
        </span>
      </div>
      <div className="flex items-center gap-2">
        <span className="text-sm text-[var(--color-text-tertiary)]">Balance:</span>
        <span
          className={cn(
            'font-medium',
            hasEnoughCredits
              ? 'text-success-600 dark:text-success-400'
              : 'text-error-600 dark:text-error-400'
          )}
        >
          {safeBalance.toLocaleString()}
        </span>
        {!hasEnoughCredits && (
          <AlertTriangle className="h-4 w-4 text-error-500" />
        )}
      </div>
    </div>
  );
}
