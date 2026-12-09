/**
 * ProTrialBanner Component
 * Shows Pro trial CTA, active trial countdown, or post-trial upgrade prompt.
 *
 * Display logic:
 *   canStartTrial === true               → "Start free trial" CTA
 *   reason === 'trial_active'            → Days-remaining countdown + upgrade link
 *   reason === 'trial_used'              → Expired banner + upgrade CTA
 *   reason === 'already_subscribed'      → Hidden (user already on a paid plan)
 */

import { memo, useState, useEffect, useCallback } from 'react';
import { useTranslation } from 'react-i18next';
import { Sparkles, Clock, ArrowRight, CheckCircle2 } from 'lucide-react';
import { cn } from '@/lib/utils';
import { Button } from '@d-sket/design-system';
import { subscriptionApi, type TrialStatus, ApiError } from '@/lib/api';
import { logger } from '@/lib/logger';
import { toast } from '@/hooks/mvvm/useToastVM';

export interface ProTrialBannerProps {
  className?: string;
  /** Called when the user clicks an upgrade CTA — typically switches to the plans tab */
  onUpgrade?: () => void;
  /** Called after a trial is successfully started — typically refreshes subscription */
  onSubscriptionChange?: () => void;
}

export const ProTrialBanner = memo(function ProTrialBanner({
  className,
  onUpgrade,
  onSubscriptionChange,
}: ProTrialBannerProps) {
  const { t } = useTranslation('billing');
  const [trialStatus, setTrialStatus] = useState<TrialStatus | null>(null);
  const [isStarting, setIsStarting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [started, setStarted] = useState(false);

  useEffect(() => {
    subscriptionApi
      .getTrialStatus()
      .then(setTrialStatus)
      .catch((err) => logger.warn('Failed to fetch trial status', err));
  }, []);

  const handleStartTrial = useCallback(async () => {
    setIsStarting(true);
    setError(null);
    try {
      await subscriptionApi.startTrial();
      setStarted(true);
      onSubscriptionChange?.();
      // Refresh banner to show countdown
      const updated = await subscriptionApi.getTrialStatus();
      setTrialStatus(updated);
    } catch (err) {
      if (err instanceof ApiError && err.status === 409) {
        const message = t('trial.errors.alreadyUsed');
        setError(message);
        toast.error(message);
        setTrialStatus((prev) =>
          prev ? { ...prev, canStartTrial: false, reason: 'trial_used' } : prev
        );
      } else {
        logger.error('Failed to start trial', err);
        const message = t('trial.errors.startFailed');
        setError(message);
        toast.error(message);
      }
    } finally {
      setIsStarting(false);
    }
  }, [t, onSubscriptionChange]);

  // Not loaded yet or user is already on a paid plan — render nothing
  if (!trialStatus || trialStatus.reason === 'already_subscribed') return null;

  // ── Trial active ─────────────────────────────────────────────────────────
  if (trialStatus.reason === 'trial_active') {
    const days = trialStatus.daysRemaining ?? 0;
    const trialEnd = trialStatus.trialEnd
      ? new Intl.DateTimeFormat(undefined, { month: 'short', day: 'numeric' }).format(
          new Date(trialStatus.trialEnd)
        )
      : null;

    return (
      <div
        className={cn(
          'rounded-xl border border-blue-200 bg-blue-50 dark:border-blue-800 dark:bg-blue-950/40 px-4 py-3',
          className
        )}
      >
        <div className="flex items-center gap-3">
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-blue-100 dark:bg-blue-900">
            <Clock className="h-5 w-5 text-blue-600 dark:text-blue-400" />
          </div>
          <div className="flex-1 min-w-0">
            <p className="text-sm font-semibold text-blue-800 dark:text-blue-200">
              {t('trial.active.title', { days })}
            </p>
            {trialEnd && (
              <p className="text-xs text-blue-600 dark:text-blue-400 mt-0.5">
                {t('trial.active.expiresOn', { date: trialEnd })}
              </p>
            )}
          </div>
          <Button
            variant="outline"
            size="sm"
            onClick={onUpgrade}
            className="shrink-0"
          >
            {t('trial.active.upgradeCta')}
            <ArrowRight className="ml-1 h-3.5 w-3.5" />
          </Button>
        </div>
      </div>
    );
  }

  // ── Trial expired ─────────────────────────────────────────────────────────
  if (trialStatus.reason === 'trial_used') {
    return (
      <div
        className={cn(
          'rounded-xl border border-warning-200 bg-warning-50 dark:border-warning-800 dark:bg-warning-950/40 px-4 py-3',
          className
        )}
      >
        <div className="flex items-center gap-3">
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-warning-100 dark:bg-warning-900">
            <Sparkles className="h-5 w-5 text-warning-600 dark:text-warning-400" />
          </div>
          <div className="flex-1 min-w-0">
            <p className="text-sm font-semibold text-warning-800 dark:text-warning-200">
              {t('trial.expired.title')}
            </p>
            <p className="text-xs text-warning-600 dark:text-warning-400 mt-0.5">
              {t('trial.expired.subtitle')}
            </p>
          </div>
          <Button variant="primary" size="sm" onClick={onUpgrade} className="shrink-0">
            {t('trial.expired.upgradeCta')}
            <ArrowRight className="ml-1 h-3.5 w-3.5" />
          </Button>
        </div>
      </div>
    );
  }

  // ── Start trial CTA ───────────────────────────────────────────────────────
  if (trialStatus.canStartTrial) {
    if (started) {
      return (
        <div
          className={cn(
            'rounded-xl border border-success-200 bg-success-50 dark:border-success-800 dark:bg-success-950/40 px-4 py-3',
            className
          )}
        >
          <div className="flex items-center gap-3">
            <CheckCircle2 className="h-5 w-5 shrink-0 text-success-500" />
            <p className="text-sm font-medium text-success-700 dark:text-success-300">
              {t('trial.started.message')}
            </p>
          </div>
        </div>
      );
    }

    const days = trialStatus.trialDays ?? 14;

    return (
      <div
        className={cn(
          'rounded-xl border border-primary-200 bg-gradient-to-r from-primary-50 to-purple-50 dark:border-primary-800 dark:from-primary-950/40 dark:to-purple-950/40 p-5',
          className
        )}
      >
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center">
          <div className="flex flex-1 min-w-0 items-center gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-primary-100 dark:bg-primary-900">
              <Sparkles className="h-5 w-5 text-primary-600 dark:text-primary-400" />
            </div>
            <div>
              <p className="text-sm font-semibold text-[var(--color-text-primary)]">
                {t('trial.cta.title', { days })}
              </p>
              <p className="text-xs text-[var(--color-text-secondary)] mt-0.5">
                {t('trial.cta.subtitle')}
              </p>
            </div>
          </div>
          <div className="flex shrink-0 flex-col items-end gap-1">
            {error && <p role="alert" className="text-xs text-error-600">{error}</p>}
            <Button
              variant="primary"
              size="sm"
              onClick={handleStartTrial}
              isLoading={isStarting}
              disabled={isStarting}
              className="hover:shadow-[var(--shadow-cta-glow)] hover:-translate-y-px active:translate-y-0"
            >
              {!isStarting && <Sparkles className="mr-1 h-3.5 w-3.5" />}
              {t('trial.cta.button', { days })}
            </Button>
          </div>
        </div>
      </div>
    );
  }

  return null;
});

export default ProTrialBanner;
