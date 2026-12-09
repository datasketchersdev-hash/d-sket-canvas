/**
 * HistorySkeleton — 회의 히스토리 로딩 스켈레톤
 */

import { useTranslation } from 'react-i18next';

export function HistorySkeleton() {
  const { t } = useTranslation('meeting');
  return (
    <div className="space-y-3 p-4" aria-busy="true" aria-label={t('history.loadingLabel')}>
      {[...Array(3)].map((_, i) => (
        <div key={i} className="animate-pulse rounded-xl border border-[var(--color-border)] bg-[var(--color-surface-2)] p-4">
          <div className="mb-3 h-3 w-24 rounded bg-[var(--color-border)]" />
          <div className="mb-2 h-4 w-1/2 rounded bg-[var(--color-border)]" />
          <div className="h-3 w-1/3 rounded bg-[var(--color-border)]" />
        </div>
      ))}
    </div>
  );
}
