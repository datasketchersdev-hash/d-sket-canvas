/**
 * CreditExplainer — "크레딧이란?" 교육 섹션
 * Plans 탭과 Credits 탭에서 사용
 */
import { memo, type ComponentType } from 'react';
import { useTranslation } from 'react-i18next';
import { Mic, Brain, FileText, Zap, Sparkles, CreditCard, ArrowRight } from 'lucide-react';
import { cn } from '@/lib/utils';
import { Button } from '@d-sket/design-system';

interface CreditCostItem {
  icon: ComponentType<{ className?: string }>;
  key: string;
  cost: number;
  unit?: string;
  color: string;
  bg: string;
}

const CREDIT_COSTS: CreditCostItem[] = [
  { icon: Zap, key: 'meetingStart', cost: 5, color: 'text-amber-500', bg: 'bg-amber-50 dark:bg-amber-950/30' },
  { icon: Mic, key: 'speechRecognition', cost: 1, unit: '/분', color: 'text-blue-500', bg: 'bg-blue-50 dark:bg-blue-950/30' },
  { icon: Brain, key: 'aiStructuring', cost: 3, color: 'text-purple-500', bg: 'bg-purple-50 dark:bg-purple-950/30' },
  { icon: FileText, key: 'aiSummary', cost: 5, color: 'text-primary-500', bg: 'bg-primary-50 dark:bg-primary-950/30' },
];

export interface CreditExplainerProps {
  className?: string;
  onBuyCredits?: () => void;
}

export const CreditExplainer = memo(function CreditExplainer({ className, onBuyCredits }: CreditExplainerProps) {
  const { t } = useTranslation('billing');

  return (
    <div className={cn(
      'rounded-2xl border border-[var(--glass-border)] bg-gradient-to-br from-primary-50/50 via-transparent to-purple-50/30 dark:from-primary-950/30 dark:to-purple-950/20 backdrop-blur-xl shadow-xl p-6',
      className
    )}>
      {/* 제목 */}
      <div className="flex items-center gap-3 mb-5">
        <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-gradient-to-br from-primary-500 to-purple-600 shadow-lg shadow-primary-500/30">
          <Sparkles className="h-5 w-5 text-white" />
        </div>
        <div>
          <h3 className="text-base font-bold text-[var(--color-text-primary)]">
            {t('credits.explainer.title')}
          </h3>
          <p className="text-xs text-[var(--color-text-secondary)]">
            {t('credits.explainer.subtitle')}
          </p>
        </div>
      </div>

      {/* 소모 기준표 */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 mb-5">
        {CREDIT_COSTS.map(({ icon: Icon, key, cost, unit, color, bg }) => (
          <div key={key} className={cn('rounded-xl p-3 border border-[var(--glass-border)]', bg)}>
            <Icon className={cn('h-4 w-4 mb-2', color)} />
            <p className="text-xs text-[var(--color-text-secondary)] mb-1">
              {t(`credits.explainer.costs.${key}`)}
            </p>
            <p className={cn('text-sm font-bold', color)}>
              {cost} {t('credits.explainer.unit')}{unit ?? ''}
            </p>
          </div>
        ))}
      </div>

      {/* 실감 예시 */}
      <div className="rounded-xl bg-[var(--glass-bg-panel)] border border-[var(--glass-border)] px-4 py-3 mb-4">
        <p className="text-sm text-[var(--color-text-primary)]">
          { }
          💡 <span className="font-semibold">{t('credits.explainer.example.title')}</span>{' '}
          {t('credits.explainer.example.desc')}
        </p>
      </div>

      {/* 별도 구매 안내 */}
      <div className="flex flex-col sm:flex-row items-start sm:items-center gap-3">
        <div className="flex items-center gap-2 text-sm text-[var(--color-text-secondary)]">
          <CreditCard className="h-4 w-4 text-primary-500" />
          <span>{t('credits.explainer.separatePurchase')}</span>
        </div>
        {onBuyCredits && (
          <Button variant="outline" size="sm" className="sm:ml-auto" onClick={onBuyCredits}>
            {t('credits.explainer.buyNow')}
            <ArrowRight className="ml-1 h-3 w-3" />
          </Button>
        )}
      </div>
    </div>
  );
});

export default CreditExplainer;
