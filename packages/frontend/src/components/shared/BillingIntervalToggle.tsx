/**
 * BillingIntervalToggle — shared monthly/yearly billing switch
 * Used in Landing page pricing section AND Billing > Plans tab.
 */

import { memo } from 'react';
import { useTranslation } from 'react-i18next';
import { Badge } from '@d-sket/design-system';
import { cn } from '@/lib/utils';
import type { BillingInterval } from '@/lib/api';

interface BillingIntervalToggleProps {
  value: BillingInterval;
  onChange: (interval: BillingInterval) => void;
  className?: string;
  /** Savings percentage to display on the yearly badge. Default 17. */
  savingsPercent?: number;
}

export const BillingIntervalToggle = memo(function BillingIntervalToggle({
  value,
  onChange,
  className,
  savingsPercent = 17,
}: BillingIntervalToggleProps) {
  const { t } = useTranslation('billing');

  return (
    <div className={cn('inline-flex items-center rounded-xl bg-[var(--color-bg-secondary)] p-1', className)}>
      <button
        type="button"
        onClick={() => onChange('monthly')}
        aria-pressed={value === 'monthly'}
        className={cn(
          'px-6 py-2 text-sm font-medium rounded-lg transition-all',
          value === 'monthly'
            ? 'bg-[var(--color-surface)] text-[var(--color-text-primary)] shadow-sm'
            : 'text-[var(--color-text-secondary)] hover:text-[var(--color-text-primary)]'
        )}
      >
        {t('plans.monthly')}
      </button>
      <button
        type="button"
        onClick={() => onChange('yearly')}
        aria-pressed={value === 'yearly'}
        className={cn(
          'flex items-center gap-2 px-6 py-2 text-sm font-medium rounded-lg transition-all',
          value === 'yearly'
            ? 'bg-[var(--color-surface)] text-[var(--color-text-primary)] shadow-sm'
            : 'text-[var(--color-text-secondary)] hover:text-[var(--color-text-primary)]'
        )}
      >
        {t('plans.yearly')}
        <Badge variant="success" className="text-xs">
          {t('plans.yearlyDiscount', { percent: savingsPercent })}
        </Badge>
      </button>
    </div>
  );
});

export default BillingIntervalToggle;
