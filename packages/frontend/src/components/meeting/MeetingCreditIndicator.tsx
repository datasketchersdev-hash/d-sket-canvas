/**
 * MeetingCreditIndicator
 * Shows real-time credit consumption for the current meeting session
 */

import { memo } from 'react';
import { Coins } from 'lucide-react';
import { useTranslation } from 'react-i18next';

import { cn } from '@/lib/utils';
import { useMeetingStateVM } from '@/hooks/mvvm/useMeetingStateVM';

interface MeetingCreditIndicatorProps {
  className?: string;
}

export const MeetingCreditIndicator = memo(function MeetingCreditIndicator({ className }: MeetingCreditIndicatorProps) {
  const { t } = useTranslation('meeting');
  const { creditsUsed, structuringCount, startingCreditsUsed } = useMeetingStateVM();

  if (creditsUsed === 0) return null;

  const chargedStructuringCount = creditsUsed > startingCreditsUsed ? structuringCount : 0;

  return (
    <div
      className={cn(
        'flex items-center gap-2 rounded-lg border border-[var(--color-border)]',
        'bg-[var(--color-surface)] px-3 py-2',
        className
      )}
    >
      <Coins className="h-4 w-4 flex-shrink-0 text-[var(--color-text-tertiary)]" />

      <div className="min-w-0 flex-1">
        <p className="text-sm font-medium text-[var(--color-text-primary)]">
          {t('creditIndicator.creditsUsed', { count: creditsUsed })}
        </p>

        {(startingCreditsUsed > 0 || chargedStructuringCount > 0) && (
          <p className="mt-0.5 text-[11px] text-[var(--color-text-tertiary)]">
            {startingCreditsUsed > 0 && t('creditIndicator.baseCost', { cost: startingCreditsUsed })}
            {startingCreditsUsed > 0 && chargedStructuringCount > 0 && ' + '}
            {chargedStructuringCount > 0 && t('creditIndicator.structuring', { count: chargedStructuringCount })}
          </p>
        )}
      </div>
    </div>
  );
});
