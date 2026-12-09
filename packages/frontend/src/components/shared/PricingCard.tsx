/**
 * PricingCard — shared plan card component
 *
 * Used in:
 *   - Landing page pricing section (ctaHref mode — renders <Link>)
 *   - Billing > Plans tab (onSelect mode — calls callback)
 */

import { memo } from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import type { TFunction } from 'i18next';
import { Check, Crown, Building2, Sparkles, Users } from 'lucide-react';
import { cn } from '@/lib/utils';
import { Button, Badge } from '@d-sket/design-system';
import {
  subscriptionApi,
  type SubscriptionPlan,
  type BillingInterval,
} from '@/lib/api';

// ── Feature rendering ────────────────────────────────────────────────────────

function formatFeatureValue(key: string, value: number | boolean, t: TFunction): string {
  if (typeof value === 'boolean') {
    return value ? t('plans.featureValues.included') : t('plans.featureValues.notIncluded');
  }
  if (value === -1) return t('plans.featureValues.unlimited');
  if (key === 'maxStorageMb') {
    return value >= 1000 ? `${(value / 1000).toFixed(0)}GB` : `${value}MB`;
  }
  if (key === 'historyRetentionDays') {
    if (value === 0) return t('plans.featureValues.notSupported');
    if (value >= 365) return t('plans.featureValues.oneYear');
    return t('plans.featureValues.days', { count: value });
  }
  if (key === 'aiPriority') {
    if (value <= 2) return t('plans.featureValues.normal');
    if (value <= 6) return t('plans.featureValues.high');
    return t('plans.featureValues.highest');
  }
  return value.toLocaleString();
}

// ── Plan icon map ────────────────────────────────────────────────────────────

const PLAN_ICONS = {
  free: Sparkles,
  pro: Crown,
  team: Users,
  enterprise: Building2,
} as const;

const DEFAULT_HIGHLIGHT_FEATURES = [
  'monthlyCredits',
  'maxTeamMembers',
  'maxWorkspaces',
  'realtimeCollaboration',
  'versionHistory',
  'apiAccess',
  'prioritySupport',
];

// ── Props ────────────────────────────────────────────────────────────────────

export interface PricingCardProps {
  plan: SubscriptionPlan;
  billingInterval: BillingInterval;
  /** Highlight outline for the selected state (used in Billing selector) */
  isSelected?: boolean;
  /** Whether this plan is the user's current subscription */
  isCurrentPlan?: boolean;
  /** Show "Current Plan" badge when isCurrentPlan is true */
  showCurrentBadge?: boolean;
  /** Called when CTA is clicked (Billing mode). Mutually exclusive with ctaHref. */
  onSelect?: (plan: SubscriptionPlan) => void;
  /**
   * When provided, CTA renders as a <Link to={ctaHref}> instead of calling onSelect.
   * Used in Landing page mode.
   */
  ctaHref?: string;
  /** Override the features displayed in the card */
  highlightFeatures?: string[];
  /** Scroll-reveal animation props */
  visible?: boolean;
  animationDelay?: number;
  className?: string;
}

// ── Component ────────────────────────────────────────────────────────────────

export const PricingCard = memo(function PricingCard({
  plan,
  billingInterval,
  isSelected = false,
  isCurrentPlan = false,
  showCurrentBadge = true,
  onSelect,
  ctaHref,
  highlightFeatures = DEFAULT_HIGHLIGHT_FEATURES,
  visible,
  animationDelay,
  className,
}: PricingCardProps) {
  const { t } = useTranslation('billing');

  const Icon = PLAN_ICONS[plan.type as keyof typeof PLAN_ICONS] ?? Sparkles;
  const price = billingInterval === 'yearly' ? plan.yearlyPriceKrw : plan.monthlyPriceKrw;
  const formattedPrice = subscriptionApi.formatPriceKrw(price);
  const monthlyEquiv = subscriptionApi.formatPriceKrw(Math.floor(plan.yearlyPriceKrw / 12));
  const savingsPercent = subscriptionApi.calculateYearlySavingsPercent(plan);

  const ctaLabel = isCurrentPlan
    ? t('plans.currentPlan')
    : plan.type === 'enterprise'
    ? t('plans.contactSales')
    : plan.monthlyPriceKrw === 0
    ? t('plans.startFree')
    : t('plans.upgrade');

  const isPro = plan.type === 'pro';

  const animStyle =
    visible !== undefined
      ? {
          opacity: visible ? 1 : 0,
          transform: visible ? 'translateY(0)' : 'translateY(2rem)',
          transition: `opacity 700ms, transform 700ms`,
          transitionDelay: visible && animationDelay !== undefined ? `${animationDelay}ms` : '0ms',
        }
      : undefined;

  return (
    <div
      className={cn(
        'relative flex flex-col rounded-2xl p-6 transition-all',
        isPro
          ? [
              'gradient-border',
              'shadow-[var(--shadow-pricing-premium)]',
              'bg-gradient-to-br from-primary-50/80 via-transparent to-purple-50/30',
              'dark:from-primary-950/50 dark:via-transparent dark:to-purple-950/20',
            ].join(' ')
          : plan.type === 'free'
          ? 'border-2 border-[var(--color-border)] bg-[var(--glass-bg-panel)]'
          : 'border-2 border-[var(--color-border)]',
        isSelected && 'ring-2 ring-primary-500',
        className
      )}
      style={animStyle}
      data-testid={`pricing-card-${plan.type}`}
    >
      {/* Popular badge */}
      {isPro && (
        <div className="absolute -top-3 left-1/2 -translate-x-1/2">
          <span className="inline-flex items-center rounded-full px-4 py-1.5 text-sm font-semibold text-white shadow-lg shadow-primary-500/40 bg-gradient-to-br from-primary-500 to-primary-700 dark:from-primary-400 dark:to-primary-600 animate-pulse">
            {t('plans.popular')}
          </span>
        </div>
      )}

      {/* Current plan badge */}
      {isCurrentPlan && showCurrentBadge && (
        <div className="absolute -top-3 right-4">
          <Badge variant="solid-success" size="lg">
            {t('plans.currentPlan')}
          </Badge>
        </div>
      )}

      {/* Plan header */}
      <div className="mb-6 text-center">
        <div
          className={cn(
            'mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-xl',
            plan.type === 'free' && 'bg-gray-100 text-gray-600 dark:bg-gray-800 dark:text-gray-300',
            plan.type === 'pro' && 'bg-primary-100 text-primary-600 dark:bg-primary-900/40 dark:text-primary-300',
            plan.type === 'team' && 'bg-teal-100 text-teal-600 dark:bg-teal-900/40 dark:text-teal-300',
            plan.type === 'enterprise' && 'bg-purple-100 text-purple-600 dark:bg-purple-900/40 dark:text-purple-300'
          )}
        >
          <Icon className="h-7 w-7" />
        </div>
        <h3
          className={cn(
            'text-xl font-bold',
            plan.type === 'free'
              ? 'text-[var(--color-text-secondary)]'
              : 'text-[var(--color-text-primary)]'
          )}
        >
          {plan.name}
        </h3>
        {plan.description && (
          <p className="mt-1 text-sm text-[var(--color-text-secondary)]">{plan.description}</p>
        )}
      </div>

      {/* Price */}
      <div className="mb-6 text-center">
        <div className="flex items-baseline justify-center gap-1">
          <span
            className={cn(
              'font-bold',
              isPro ? 'text-5xl text-[var(--color-text-primary)]' : 'text-4xl text-[var(--color-text-secondary)]'
            )}
          >
            {formattedPrice}
          </span>
          {plan.monthlyPriceKrw > 0 && (
            <span className="text-[var(--color-text-secondary)]">
              /{billingInterval === 'yearly' ? t('plans.perYear') : t('plans.perMonth')}
            </span>
          )}
        </div>

        {billingInterval === 'yearly' && plan.monthlyPriceKrw > 0 && (
          <p className="mt-1 text-sm text-[var(--color-text-tertiary)]">
            {t('plans.monthlyEquivalent', { price: monthlyEquiv, percent: savingsPercent })}
          </p>
        )}

        {plan.monthlyPriceKrw === 0 && (
          <p className="mt-1 text-sm text-[var(--color-text-tertiary)]">
            {t('plans.freeForever')}
          </p>
        )}

        {isPro && (
          <div className="mt-2 inline-flex items-center gap-1.5 rounded-full bg-primary-100 dark:bg-primary-900/30 px-3 py-1 text-xs font-semibold text-primary-700 dark:text-primary-300">
            <Sparkles className="h-3 w-3" />
            {t('plans.monthlyCreditsLabel')}
          </div>
        )}
      </div>

      {/* Features */}
      <ul className="mb-6 flex-1 space-y-3">
        {highlightFeatures.map((featureKey) => {
          const value = plan.features[featureKey as keyof typeof plan.features];
          if (value === undefined) return null;
          const isIncluded = typeof value === 'boolean' ? value : true;

          return (
            <li key={featureKey} className="flex items-start gap-3">
              <div
                className={cn(
                  'mt-0.5 flex h-5 w-5 flex-shrink-0 items-center justify-center rounded-full',
                  isIncluded
                    ? isPro
                      ? 'bg-primary-100 dark:bg-primary-900/30 text-primary-600 dark:text-primary-400'
                      : 'bg-success-100 dark:bg-success-900/30 text-success-600 dark:text-success-400'
                    : 'bg-gray-100 dark:bg-gray-800 text-gray-400 dark:text-gray-500'
                )}
              >
                <Check className="h-3 w-3" />
              </div>
              <div className="flex-1 text-sm">
                <span
                  className={
                    isIncluded
                      ? 'text-[var(--color-text-primary)]'
                      : 'text-[var(--color-text-tertiary)]'
                  }
                >
                  {t(`plans.features.${featureKey}`, featureKey)}
                </span>
                {typeof value !== 'boolean' && (
                  <span className="ml-1 font-medium text-primary-600">
                    {formatFeatureValue(featureKey, value, t)}
                  </span>
                )}
              </div>
            </li>
          );
        })}
      </ul>

      {/* CTA */}
      {ctaHref ? (
        <Button
          variant={isPro ? 'primary' : 'outline'}
          size="sm"
          className="w-full"
          asChild
        >
          <Link to={ctaHref}>{ctaLabel}</Link>
        </Button>
      ) : (
        <Button
          variant={isPro ? 'primary' : 'outline'}
          className="w-full"
          onClick={() => onSelect?.(plan)}
          disabled={isCurrentPlan}
        >
          {ctaLabel}
        </Button>
      )}
    </div>
  );
});

export default PricingCard;
