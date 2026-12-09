/**
 * UsageDashboard Component
 * Displays credit usage statistics and subscription info
 */

import { memo, useCallback } from 'react';
import {
  Sparkles,
  TrendingUp,
  Calendar,
  CreditCard,
  Clock,
  AlertTriangle,
  RefreshCw,
  Loader2,
  ArrowRight,
  Crown,
} from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { cn, getI18nLocale } from '@/lib/utils';
import { Button } from '@d-sket/design-system';
import { paymentApi } from '@/lib/api';
import { useUsageDashboard } from '@/hooks/useUsageDashboard';

export interface UsageDashboardProps {
  className?: string;
  onUpgrade?: () => void;
  onBuyCredits?: () => void;
}

export const UsageDashboard = memo(function UsageDashboard({
  className,
  onUpgrade,
  onBuyCredits,
}: UsageDashboardProps) {
  const { t } = useTranslation('billing');
  const { subscription, billingSummary, isLoading, error, invalidate } = useUsageDashboard();

  // Format date
  const formatDate = useCallback((dateString: string) => {
    const date = new Date(dateString);
    return new Intl.DateTimeFormat(getI18nLocale(), {
      year: 'numeric',
      month: 'long',
      day: 'numeric',
    }).format(date);
  }, []);

  // Get usage color
  const getUsageColor = useCallback((percent: number) => {
    if (percent >= 90) return 'text-error-500';
    if (percent >= 70) return 'text-warning-500';
    return 'text-success-500';
  }, []);

  // Get progress bar gradient class
  const getProgressBarClass = useCallback((percent: number) => {
    if (percent >= 90) return 'bg-gradient-to-r from-red-500 to-rose-600';
    if (percent >= 70) return 'bg-gradient-to-r from-amber-400 to-orange-500';
    return 'bg-gradient-to-r from-primary-500 to-purple-500';
  }, []);

  if (isLoading) {
    return (
      <div
        role="status"
        aria-label={t('usage.loading')}
        className={cn('flex items-center justify-center py-16', className)}
      >
        <Loader2 className="h-8 w-8 animate-spin text-primary-500" aria-hidden="true" />
      </div>
    );
  }

  if (error) {
    return (
      <div className={cn('flex flex-col items-center justify-center gap-4 py-16', className)}>
        <AlertTriangle className="h-10 w-10 text-error-500" />
        <p className="text-sm text-[var(--color-text-secondary)]">{error}</p>
        <Button variant="ghost" size="sm" onClick={invalidate}>
          <RefreshCw className="mr-2 h-4 w-4" />
          {t('usage.retry')}
        </Button>
      </div>
    );
  }

  return (
    <div className={cn('w-full space-y-6', className)}>
      {/* Current Plan Card */}
      <div className={cn(
        'rounded-2xl border border-[var(--glass-border)] shadow-xl p-4 sm:p-6',
        subscription?.plan?.type === 'pro' || subscription?.plan?.type === 'enterprise'
          ? 'bg-gradient-to-br from-primary-50 via-transparent to-purple-50/50 dark:from-primary-950/40 dark:to-purple-950/20 shadow-primary-500/5'
          : 'bg-gradient-to-br from-primary-50 to-white dark:from-primary-950/30 dark:to-[var(--color-surface)]'
      )}>
        <div className="flex items-start justify-between">
          <div>
            <div className="flex items-center gap-2">
              <Crown className="h-5 w-5 text-primary-500" />
              <h2 className="text-lg font-semibold text-[var(--color-text-primary)]">
                {t('usage.plan', { name: subscription?.plan?.name || 'Free' })}
              </h2>
            </div>
            <p className="mt-1 text-sm text-[var(--color-text-secondary)]">
              {subscription?.status === 'active'
                ? t('usage.activeSubscription')
                : subscription?.status === 'trialing'
                ? t('usage.trialing')
                : subscription?.status === 'canceled'
                ? t('usage.canceledNote')
                : t('usage.inactive')}
            </p>
          </div>

          {subscription?.plan?.type === 'free' && (
            <Button variant="primary" size="sm" onClick={onUpgrade}>
              {t('plans.upgrade')}
              <ArrowRight className="ml-1 h-4 w-4" />
            </Button>
          )}
        </div>

        {/* Billing info */}
        {subscription && subscription.plan.type !== 'free' && (
          <div className="mt-4 flex flex-wrap gap-4 text-sm">
            <div className="flex items-center gap-1.5 text-[var(--color-text-secondary)]">
              <Calendar className="h-4 w-4" />
              <span>
                {t(`usage.billingInterval.${subscription.billingInterval === 'yearly' ? 'yearly' : 'monthly'}`)} {t('payment.success')}
              </span>
            </div>
            <div className="flex items-center gap-1.5 text-[var(--color-text-secondary)]">
              <RefreshCw className="h-4 w-4" />
              <span>
                {subscription.autoRenew
                  ? t('usage.daysUntilRenewal', { count: subscription.daysUntilRenewal })
                  : t('usage.autoRenewOff')}
              </span>
            </div>
            <div className="flex items-center gap-1.5 text-[var(--color-text-secondary)]">
              <Clock className="h-4 w-4" />
              <span>
                {t('usage.expires', { date: formatDate(subscription.currentPeriodEnd) })}
              </span>
            </div>
          </div>
        )}
      </div>

      {/* Usage Stats Grid */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {/* Credit Usage */}
        <div className="rounded-2xl border border-[var(--glass-border)] bg-[var(--glass-bg-panel)] backdrop-blur-xl shadow-xl p-4 sm:p-5">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-primary-100 dark:bg-primary-900/30">
              <Sparkles className="h-5 w-5 text-primary-600 dark:text-primary-400" />
            </div>
            <div>
              <p className="text-sm text-[var(--color-text-secondary)]">
                {t('usage.creditUsage')}
              </p>
              <p className="text-xl font-bold text-[var(--color-text-primary)]">
                {subscription?.creditsUsed?.toLocaleString() || 0}
                <span className="text-sm font-normal text-[var(--color-text-tertiary)]">
                  {' / '}
                  {subscription?.monthlyLimit?.toLocaleString() || 100}
                </span>
              </p>
            </div>
          </div>

          {/* Progress bar */}
          <div className="mt-4">
            <div className="h-2 overflow-hidden rounded-full bg-gray-100 dark:bg-gray-800">
              <div
                className={cn(
                  'h-full rounded-full transition-all',
                  getProgressBarClass(subscription?.usagePercent || 0)
                )}
                style={{ width: `${Math.min(subscription?.usagePercent || 0, 100)}%` }}
              />
            </div>
            <div className="mt-1 flex items-center justify-between text-xs">
              <span className={getUsageColor(subscription?.usagePercent || 0)}>
                {t('usage.used', { percent: subscription?.usagePercent?.toFixed(0) || 0 })}
              </span>
              <span className="text-[var(--color-text-tertiary)]">
                {t('usage.remaining', { count: subscription?.creditsRemaining || 0 })}
              </span>
            </div>
          </div>

          {/* Low credit warning */}
          {(subscription?.usagePercent || 0) >= 80 && subscription?.plan?.type === 'free' ? (
            <div className="mt-3 rounded-lg bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800 px-3 py-2.5">
              <div className="flex items-center gap-1.5 text-xs font-medium text-amber-700 dark:text-amber-400">
                <AlertTriangle className="h-3.5 w-3.5" />
                <span>{t('usage.lowCredits')}</span>
              </div>
              <Button variant="primary" size="sm" className="mt-2 w-full text-xs" onClick={onUpgrade}>
                <Crown className="h-3 w-3 mr-1" />
                {t('usage.upgradeToPro')}
              </Button>
            </div>
          ) : (subscription?.usagePercent || 0) >= 80 ? (
            <div className="mt-3 flex items-center gap-1.5 text-xs text-warning-600">
              <AlertTriangle className="h-3.5 w-3.5" />
              <span>{t('usage.lowCredits')}</span>
            </div>
          ) : null}

          {/* Buy more button */}
          <Button
            variant="ghost"
            size="sm"
            className="mt-3 w-full"
            onClick={onBuyCredits}
          >
            {t('usage.buyCredits')}
          </Button>
        </div>

        {/* Monthly Spent */}
        <div className="rounded-2xl border border-[var(--glass-border)] bg-[var(--glass-bg-panel)] backdrop-blur-xl shadow-xl p-4 sm:p-5">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-blue-100 dark:bg-blue-900/30">
              <TrendingUp className="h-5 w-5 text-blue-600 dark:text-blue-400" />
            </div>
            <div>
              <p className="text-sm text-[var(--color-text-secondary)]">
                {t('usage.thisMonthSpent')}
              </p>
              <p className="text-xl font-bold text-[var(--color-text-primary)]">
                {paymentApi.formatPriceKrw(billingSummary?.thisMonthSpent || 0)}
              </p>
            </div>
          </div>
          <p className="mt-4 text-xs text-[var(--color-text-tertiary)]">
            {t('usage.totalSpent')} {paymentApi.formatPriceKrw(billingSummary?.totalSpent || 0)}
          </p>
        </div>

        {/* Payment Count */}
        <div className="rounded-2xl border border-[var(--glass-border)] bg-[var(--glass-bg-panel)] backdrop-blur-xl shadow-xl p-4 sm:p-5">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-purple-100 dark:bg-purple-900/30">
              <CreditCard className="h-5 w-5 text-purple-600 dark:text-purple-400" />
            </div>
            <div>
              <p className="text-sm text-[var(--color-text-secondary)]">
                {t('usage.paymentCount')}
              </p>
              <p className="text-xl font-bold text-[var(--color-text-primary)]">
                {billingSummary?.paymentCount || 0}
                <span className="text-sm font-normal text-[var(--color-text-tertiary)]">
                  {t('usage.count')}
                </span>
              </p>
            </div>
          </div>
        </div>

        {/* Next Billing */}
        <div className="rounded-2xl border border-[var(--glass-border)] bg-[var(--glass-bg-panel)] backdrop-blur-xl shadow-xl p-4 sm:p-5">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-green-100 dark:bg-green-900/30">
              <Calendar className="h-5 w-5 text-green-600 dark:text-green-400" />
            </div>
            <div>
              <p className="text-sm text-[var(--color-text-secondary)]">
                {t('usage.nextBilling')}
              </p>
              {billingSummary?.nextBillingDate ? (
                <p className="text-lg font-bold text-[var(--color-text-primary)]">
                  {formatDate(billingSummary.nextBillingDate)}
                </p>
              ) : (
                <p className="text-sm text-[var(--color-text-tertiary)]">
                  {t('usage.noScheduledPayment')}
                </p>
              )}
            </div>
          </div>
          {billingSummary?.nextBillingAmount && (
            <p className="mt-4 text-xs text-[var(--color-text-tertiary)]">
              {t('usage.expectedAmount')} {paymentApi.formatPriceKrw(billingSummary.nextBillingAmount)}
            </p>
          )}
        </div>
      </div>

      {/* Recent Payments */}
      {billingSummary?.recentPayments && billingSummary.recentPayments.length > 0 && (
        <div className="rounded-2xl border border-[var(--glass-border)] bg-[var(--glass-bg-panel)] backdrop-blur-xl shadow-xl p-4 sm:p-5">
          <h3 className="mb-4 text-sm font-semibold text-[var(--color-text-primary)]">
            {t('usage.recentPayments')}
          </h3>
          <div className="space-y-3">
            {billingSummary.recentPayments.slice(0, 5).map((payment) => (
              <div
                key={payment.id}
                className="flex items-center justify-between rounded-lg bg-gray-50 dark:bg-gray-800/50 px-4 py-3"
              >
                <div className="flex items-center gap-3">
                  <div
                    className={cn(
                      'flex h-8 w-8 items-center justify-center rounded-lg',
                      payment.status === 'completed'
                        ? 'bg-success-100 dark:bg-success-900/30 text-success-600 dark:text-success-400'
                        : payment.status === 'refunded'
                        ? 'bg-purple-100 dark:bg-purple-900/30 text-purple-600 dark:text-purple-400'
                        : 'bg-gray-100 dark:bg-gray-800 text-gray-600 dark:text-gray-400'
                    )}
                  >
                    <CreditCard className="h-4 w-4" />
                  </div>
                  <div>
                    <p className="text-sm font-medium text-[var(--color-text-primary)]">
                      {payment.description || paymentApi.getPaymentTypeText(payment.type)}
                    </p>
                    <p className="text-xs text-[var(--color-text-tertiary)]">
                      {formatDate(payment.createdAt)}
                    </p>
                  </div>
                </div>
                <div className="text-right">
                  <p
                    className={cn(
                      'text-sm font-medium',
                      payment.type === 'refund'
                        ? 'text-error-600'
                        : 'text-[var(--color-text-primary)]'
                    )}
                  >
                    {payment.type === 'refund' ? '-' : ''}
                    {paymentApi.formatPriceKrw(payment.amount)}
                  </p>
                  <p className="text-xs text-[var(--color-text-tertiary)]">
                    {paymentApi.getPaymentStatusText(payment.status)}
                  </p>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
});

export default UsageDashboard;
