/**
 * SubscriptionManagement Component
 * Manage current subscription (change plan, cancel, reactivate)
 */

import { memo, useState, useCallback } from 'react';
import { useTranslation } from 'react-i18next';
import { useQuery } from '@tanstack/react-query';
import { toast } from '@/hooks/mvvm/useToastVM';
import {
  Crown,
  AlertTriangle,
  Loader2,
  ArrowUpRight,
  ArrowDownRight,
  RefreshCw,
  X,
  Calendar,
  CreditCard,
} from 'lucide-react';
import { cn } from '@/lib/utils';
import { Button } from '@d-sket/design-system';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from '@d-sket/design-system';
import {
  subscriptionApi,
  type Subscription,
  type SubscriptionPlan,
  type BillingInterval,
} from '@/lib/api';
import { queryKeys } from '@/lib/queryKeys';
import { logger } from '@/lib/logger';

export interface SubscriptionManagementProps {
  className?: string;
  subscription: Subscription | null;
  onSubscriptionChange?: () => void;
}

export const SubscriptionManagement = memo(function SubscriptionManagement({
  className,
  subscription,
  onSubscriptionChange,
}: SubscriptionManagementProps) {
  const { t } = useTranslation('billing');

  // #1317 E-3: useQuery로 마이그레이션 — isMounted/cleanup 무료, 캐시 공유
  const { data: plansData, error: plansError } = useQuery({
    queryKey: queryKeys.subscription.plans(),
    queryFn: () => subscriptionApi.getPlans(),
  });
  const plans = plansData?.plans ?? [];
  if (plansError) {
    logger.error('Failed to fetch plans:', plansError);
  }

  // isLoading은 mutation(cancel/reactivate/changePlan) 전용으로 의미 변경
  const [isLoading, setIsLoading] = useState(false);
  const [showCancelDialog, setShowCancelDialog] = useState(false);
  const [showChangePlanDialog, setShowChangePlanDialog] = useState(false);
  const [cancelReason, setCancelReason] = useState('');
  const [cancelImmediate, setCancelImmediate] = useState(false);
  const [selectedNewPlan, setSelectedNewPlan] = useState<SubscriptionPlan | null>(null);
  const [newBillingInterval, setNewBillingInterval] = useState<BillingInterval>('monthly');
  const [error, setError] = useState<string | null>(null);

  // Cancel subscription
  const handleCancel = useCallback(async () => {
    // #394: 폼 유효성 검증
    const trimmedReason = cancelReason.trim();
    if (trimmedReason.length > 500) {
      setError(t('subscription.cancel.reasonTooLong'));
      return;
    }

    setIsLoading(true);
    setError(null);

    try {
      await subscriptionApi.cancel({
        immediate: cancelImmediate,
        reason: trimmedReason || undefined,
      });
      setShowCancelDialog(false);
      onSubscriptionChange?.();
    } catch (err) {
      const message = (err as Error).message || t('subscription.errors.cancelFailed');
      setError(message);
      toast.error(t('subscription.errors.cancelFailed'), message);
    } finally {
      setIsLoading(false);
    }
  }, [cancelImmediate, cancelReason, onSubscriptionChange, t]);

  // Reactivate subscription
  const handleReactivate = useCallback(async () => {
    setIsLoading(true);
    setError(null);

    try {
      await subscriptionApi.reactivate();
      onSubscriptionChange?.();
    } catch (err) {
      const message = (err as Error).message || t('subscription.errors.reactivateFailed');
      setError(message);
      toast.error(t('subscription.errors.reactivateFailed'), message);
    } finally {
      setIsLoading(false);
    }
  }, [onSubscriptionChange, t]);

  // Toggle auto-renew
  const handleToggleAutoRenew = useCallback(async () => {
    if (!subscription) return;

    setIsLoading(true);
    setError(null);

    try {
      await subscriptionApi.update({
        autoRenew: !subscription.autoRenew,
      });
      onSubscriptionChange?.();
    } catch (err) {
      const message = (err as Error).message || t('subscription.errors.settingsChangeFailed');
      setError(message);
      toast.error(t('subscription.errors.settingsChangeFailed'), message);
    } finally {
      setIsLoading(false);
    }
  }, [subscription, onSubscriptionChange, t]);

  // Change plan
  const handleChangePlan = useCallback(async () => {
    if (!selectedNewPlan) return;

    setIsLoading(true);
    setError(null);

    try {
      await subscriptionApi.changePlan({
        newPlanType: selectedNewPlan.type,
        billingInterval: newBillingInterval,
        immediate: selectedNewPlan.monthlyPriceKrw > (subscription?.plan?.monthlyPriceKrw || 0),
      });
      setShowChangePlanDialog(false);
      toast.success(t('subscription.planChangeSuccess'));
      onSubscriptionChange?.();
    } catch (err) {
      const message = (err as Error).message || t('subscription.errors.planChangeFailed');
      setError(message);
      toast.error(t('subscription.errors.planChangeFailed'), message);
    } finally {
      setIsLoading(false);
    }
  }, [selectedNewPlan, newBillingInterval, subscription, onSubscriptionChange, t]);

  // Format date
  const formatDate = useCallback((dateString: string | null | undefined) => {
    if (!dateString) return '-';
    const date = new Date(dateString);
    if (isNaN(date.getTime())) return '-';
    return new Intl.DateTimeFormat('ko-KR', {
      year: 'numeric',
      month: 'long',
      day: 'numeric',
    }).format(date);
  }, []);

  if (!subscription) {
    return null;
  }

  const currentPlan = subscription.plan;
  const isCanceled = subscription.status === 'canceled';
  const isPastDue = subscription.status === 'past_due';
  const isFreePlan = currentPlan?.type === 'free';

  return (
    <div className={cn('w-full', className)}>
      {/* Error message */}
      {error && (
        <div className="mb-4 rounded-lg bg-error-50 border border-error-200 px-4 py-3 text-sm text-error-700">
          {error}
        </div>
      )}

      {/* Subscription details card */}
      <div className="rounded-2xl border border-[var(--glass-border)] bg-[var(--glass-bg-panel)] backdrop-blur-xl shadow-xl p-4 sm:p-6">
        <div className="flex items-start justify-between">
          <div className="flex items-center gap-3">
            <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-primary-100 dark:bg-primary-900/30">
              <Crown className="h-6 w-6 text-primary-600" />
            </div>
            <div>
              <h3 className="text-lg font-semibold text-[var(--color-text-primary)]">
                {t('subscription.planName', { name: currentPlan?.name || 'Free' })}
              </h3>
              <p className="text-sm text-[var(--color-text-secondary)]">
                {t(`subscription.billingLabel.${subscription.billingInterval}` as const)}
                {currentPlan?.monthlyPriceKrw
                  ? ` · ${subscriptionApi.formatPriceKrw(
                      subscription.billingInterval === 'yearly'
                        ? currentPlan.yearlyPriceKrw
                        : currentPlan.monthlyPriceKrw
                    )}`
                  : ` · ${t('subscription.free')}`}
              </p>
            </div>
          </div>

          {/* Status badge */}
          <span
            className={cn(
              'rounded-full px-3 py-1 text-xs font-medium',
              subscription.status === 'active'
                ? 'bg-success-100 text-success-700 dark:bg-success-900/30 dark:text-success-300'
                : subscription.status === 'trialing'
                ? 'bg-blue-100 text-blue-700 dark:bg-blue-900/30 dark:text-blue-300'
                : subscription.status === 'canceled'
                ? 'bg-warning-100 text-warning-700 dark:bg-warning-900/30 dark:text-warning-300'
                : subscription.status === 'past_due'
                ? 'bg-error-100 text-error-700 dark:bg-error-900/30 dark:text-error-300'
                : 'bg-gray-100 text-gray-700 dark:bg-gray-800 dark:text-gray-300'
            )}
          >
            {subscription.status === 'active'
              ? t('subscription.status.active')
              : subscription.status === 'trialing'
              ? t('subscription.status.trialing')
              : subscription.status === 'canceled'
              ? t('subscription.status.canceled')
              : subscription.status === 'past_due'
              ? t('subscription.status.pastDue')
              : subscription.status === 'expired'
              ? t('subscription.status.expired')
              : subscription.status}
          </span>
        </div>

        {/* Canceled warning */}
        {isCanceled && subscription.cancelAt && (
          <div className="mt-4 flex items-start gap-2 rounded-lg bg-warning-50 dark:bg-warning-900/20 border border-warning-200 dark:border-warning-800 px-4 py-3">
            <AlertTriangle className="h-5 w-5 text-warning-600 dark:text-warning-400 flex-shrink-0" />
            <div>
              <p className="text-sm font-medium text-warning-700 dark:text-warning-300">
                {t('subscription.canceledWarning')}
              </p>
              <p className="mt-1 text-xs text-warning-600 dark:text-warning-400">
                {t('subscription.canceledUntil', { date: formatDate(subscription.cancelAt) })}
              </p>
            </div>
          </div>
        )}

        {/* #392: past_due warning + 결제 수단 업데이트 CTA */}
        {isPastDue && (
          <div className="mt-4 flex items-start gap-2 rounded-lg bg-error-50 border border-error-200 px-4 py-3">
            <AlertTriangle className="h-5 w-5 text-error-600 flex-shrink-0 mt-0.5" />
            <div className="flex-1">
              <p className="text-sm font-medium text-error-700">
                {t('subscription.pastDue.title')}
              </p>
              <p className="mt-1 text-xs text-error-600">
                {t('subscription.pastDue.description')}
              </p>
              <Button
                variant="outline"
                size="sm"
                className="mt-3 border-error-300 text-error-700 hover:bg-error-100"
                onClick={() => window.open('mailto:support@d-sket.io', '_blank')}
              >
                <CreditCard className="h-4 w-4 mr-1" />
                {t('subscription.pastDue.updatePayment')}
              </Button>
            </div>
          </div>
        )}

        {/* Subscription info */}
        <div className="mt-6 grid gap-4 sm:grid-cols-3">
          <div className="rounded-lg bg-[var(--color-bg-secondary)] px-4 py-3">
            <div className="flex items-center gap-2 text-[var(--color-text-secondary)]">
              <Calendar className="h-4 w-4" />
              <span className="text-xs">{t('subscription.currentPeriod')}</span>
            </div>
            <p className="mt-1 text-sm font-medium text-[var(--color-text-primary)]">
              {formatDate(subscription.currentPeriodStart)} - {formatDate(subscription.currentPeriodEnd)}
            </p>
          </div>

          <div className="rounded-lg bg-[var(--color-bg-secondary)] px-4 py-3">
            <div className="flex items-center gap-2 text-[var(--color-text-secondary)]">
              <RefreshCw className="h-4 w-4" />
              <span className="text-xs">{t('subscription.autoRenew')}</span>
            </div>
            <div className="mt-1 flex items-center gap-2">
              <span className="text-sm font-medium text-[var(--color-text-primary)]">
                {subscription.autoRenew ? t('subscription.on') : t('subscription.off')}
              </span>
              {!isFreePlan && !isCanceled && (
                <button
                  type="button"
                  onClick={handleToggleAutoRenew}
                  disabled={isLoading}
                  className="text-xs text-[var(--color-button-selected-foreground)] hover:underline"
                >
                  {t('subscription.change')}
                </button>
              )}
            </div>
          </div>

          <div className="rounded-lg bg-[var(--color-bg-secondary)] px-4 py-3">
            <div className="flex items-center gap-2 text-[var(--color-text-secondary)]">
              <CreditCard className="h-4 w-4" />
              <span className="text-xs">{t('subscription.monthlyCredits')}</span>
            </div>
            <p className="mt-1 text-sm font-medium text-[var(--color-text-primary)]">
              {currentPlan?.monthlyCredits?.toLocaleString() || 100}
            </p>
          </div>
        </div>

        {/* Actions */}
        <div className="mt-6 flex flex-wrap gap-3">
          {!isFreePlan && !isCanceled && (
            <>
              <Button
                variant="outline"
                size="sm"
                onClick={() => setShowChangePlanDialog(true)}
              >
                <ArrowUpRight className="h-4 w-4 mr-1" />
                {t('subscription.changePlan')}
              </Button>
              <Button
                variant="ghost"
                size="sm"
                onClick={() => setShowCancelDialog(true)}
                className="text-error-500 hover:text-error-600 hover:bg-error-50"
              >
                <X className="h-4 w-4 mr-1" />
                {t('subscription.cancelSubscription')}
              </Button>
            </>
          )}

          {isCanceled && (
            <Button
              variant="primary"
              size="sm"
              onClick={handleReactivate}
              disabled={isLoading}
            >
              {isLoading ? (
                <Loader2 className="h-4 w-4 mr-1 animate-spin" />
              ) : (
                <RefreshCw className="h-4 w-4 mr-1" />
              )}
              {t('subscription.reactivate')}
            </Button>
          )}
        </div>
      </div>

      {/* Cancel Dialog */}
      <Dialog open={showCancelDialog} onOpenChange={setShowCancelDialog}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <AlertTriangle className="h-5 w-5 text-warning-500" />
              {t('subscription.cancel.title')}
            </DialogTitle>
            <DialogDescription>
              {t('subscription.cancel.description')}
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-4 py-4">
            <div>
              <label className="text-sm font-medium text-[var(--color-text-primary)]">
                {t('subscription.cancel.reasonLabel')}
              </label>
              <textarea
                value={cancelReason}
                onChange={(e) => setCancelReason(e.target.value)}
                placeholder={t('subscription.cancel.reasonPlaceholder')}
                className="mt-1 w-full rounded-lg border border-[var(--color-border)] bg-[var(--color-surface)] px-3 py-2 text-sm resize-none"
                rows={3}
                maxLength={500}
                aria-describedby="cancel-reason-count"
              />
              {/* #394: 문자 수 카운터 */}
              <p
                id="cancel-reason-count"
                className={cn(
                  'mt-1 text-right text-xs',
                  cancelReason.length > 450
                    ? 'text-warning-600'
                    : 'text-[var(--color-text-tertiary)]'
                )}
              >
                {cancelReason.length} / 500
              </p>
            </div>

            <label className="flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={cancelImmediate}
                onChange={(e) => setCancelImmediate(e.target.checked)}
                className="rounded border-[var(--color-border)]"
              />
              <span className="text-sm text-[var(--color-text-secondary)]">
                {t('subscription.cancel.immediate')}
              </span>
            </label>
          </div>

          <DialogFooter>
            <Button
              variant="ghost"
              onClick={() => setShowCancelDialog(false)}
              disabled={isLoading}
            >
              {t('subscription.cancel.goBack')}
            </Button>
            <Button
              variant="primary"
              onClick={handleCancel}
              disabled={isLoading}
              className="bg-error-500 hover:bg-error-600"
            >
              {isLoading ? (
                <Loader2 className="h-4 w-4 mr-1 animate-spin" />
              ) : null}
              {t('subscription.cancel.confirm')}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Change Plan Dialog */}
      <Dialog open={showChangePlanDialog} onOpenChange={setShowChangePlanDialog}>
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>{t('subscription.changePlanDialog.title')}</DialogTitle>
            <DialogDescription>
              {t('subscription.changePlanDialog.description')}
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-4 py-4">
            {/* Billing interval toggle */}
            <div className="flex justify-center">
              <div className="inline-flex items-center rounded-lg bg-[var(--color-bg-secondary)] p-1">
                <button
                  onClick={() => setNewBillingInterval('monthly')}
                  className={cn(
                    'px-4 py-1.5 text-sm font-medium rounded-md transition-all',
                    newBillingInterval === 'monthly'
                      ? 'bg-[var(--color-surface)] shadow-sm'
                      : 'text-[var(--color-text-secondary)]'
                  )}
                >
                  {t('subscription.changePlanDialog.monthly')}
                </button>
                <button
                  onClick={() => setNewBillingInterval('yearly')}
                  className={cn(
                    'px-4 py-1.5 text-sm font-medium rounded-md transition-all',
                    newBillingInterval === 'yearly'
                      ? 'bg-[var(--color-surface)] shadow-sm'
                      : 'text-[var(--color-text-secondary)]'
                  )}
                >
                  {t('subscription.changePlanDialog.yearly')}
                </button>
              </div>
            </div>

            {/* Plan options */}
            <div className="space-y-2">
              {plans
                .filter((plan) => plan.type !== currentPlan?.type)
                .map((plan) => {
                  const isUpgrade = plan.monthlyPriceKrw > (currentPlan?.monthlyPriceKrw || 0);
                  const price =
                    newBillingInterval === 'yearly'
                      ? plan.yearlyPriceKrw
                      : plan.monthlyPriceKrw;

                  return (
                    <label
                      key={plan.id}
                      className={cn(
                        'flex items-center gap-4 rounded-lg border-2 p-4 cursor-pointer transition-all',
                        selectedNewPlan?.id === plan.id
                          ? 'border-primary-500 bg-primary-50'
                          : 'border-[var(--color-border)] hover:border-primary-200'
                      )}
                    >
                      <input
                        type="radio"
                        name="newPlan"
                        checked={selectedNewPlan?.id === plan.id}
                        onChange={() => setSelectedNewPlan(plan)}
                        className="h-4 w-4 text-primary-500"
                      />
                      <div className="flex-1">
                        <div className="flex items-center gap-2">
                          <span className="font-medium text-[var(--color-text-primary)]">
                            {plan.name}
                          </span>
                          {isUpgrade ? (
                            <ArrowUpRight className="h-4 w-4 text-success-500" />
                          ) : (
                            <ArrowDownRight className="h-4 w-4 text-warning-500" />
                          )}
                        </div>
                        <p className="text-sm text-[var(--color-text-secondary)]">
                          {t('subscription.changePlanDialog.creditsPerMonth', { amount: plan.monthlyCredits.toLocaleString() })}
                        </p>
                      </div>
                      <div className="text-right">
                        <p className="font-semibold text-[var(--color-text-primary)]">
                          {subscriptionApi.formatPriceKrw(price)}
                        </p>
                        <p className="text-xs text-[var(--color-text-tertiary)]">
                          /{newBillingInterval === 'yearly' ? t('subscription.perYear') : t('subscription.perMonth')}
                        </p>
                      </div>
                    </label>
                  );
                })}
            </div>
          </div>

          <DialogFooter>
            <Button
              variant="ghost"
              onClick={() => setShowChangePlanDialog(false)}
              disabled={isLoading}
            >
              {t('common:cancel')}
            </Button>
            <Button
              variant="primary"
              onClick={handleChangePlan}
              disabled={!selectedNewPlan || isLoading}
            >
              {isLoading ? (
                <Loader2 className="h-4 w-4 mr-1 animate-spin" />
              ) : null}
              {t('subscription.changePlan')}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
});

export default SubscriptionManagement;
