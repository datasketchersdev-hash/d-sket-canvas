/**
 * SummaryTab (#828)
 *
 * Extracted from MeetingEndDialog.tsx.
 * Shows AI-generated meeting summary: decisions, next actions, open issues.
 */

import type * as React from 'react';
import * as Tabs from '@radix-ui/react-tabs';
import { useTranslation } from 'react-i18next';
import { CheckCircle2, ArrowRight, HelpCircle, Sparkles, Plus } from 'lucide-react';
import { Button } from '@d-sket/design-system';

import type { useMeetingSummary } from '@/hooks/mvvm/useMeetingStateVM';

interface SummaryTabProps {
  summary: ReturnType<typeof useMeetingSummary>;
  canCreateSummaryNodes?: boolean;
  summaryNodesCreated?: boolean;
  onCreateSummaryNodes?: () => void;
}

export function SummaryTab({
  summary,
  canCreateSummaryNodes = false,
  summaryNodesCreated = false,
  onCreateSummaryNodes,
}: SummaryTabProps) {
  const { t } = useTranslation('meeting');

  return (
    <Tabs.Content value="summary" className="p-6">
      {summary ? (
        <div className="space-y-5">
          <div className="flex justify-end">
            <Button
              variant="outline"
              size="sm"
              className="gap-2"
              onClick={onCreateSummaryNodes}
              disabled={!canCreateSummaryNodes}
            >
              <Plus className="h-4 w-4" />
              {summaryNodesCreated
                ? t('endDialog.summary.createdNodes')
                : t('endDialog.summary.createNodes')}
            </Button>
          </div>
          <SummarySection
            icon={<CheckCircle2 className="h-4 w-4 text-green-500" />}
            title={t('endDialog.summary.decisions')}
            items={summary.decisions}
            emptyMessage={t('endDialog.summary.decisionsEmpty')}
          />
          <SummarySection
            icon={<ArrowRight className="h-4 w-4 text-blue-500" />}
            title={t('endDialog.summary.nextActions')}
            items={summary.nextActions}
            emptyMessage={t('endDialog.summary.nextActionsEmpty')}
          />
          <SummarySection
            icon={<HelpCircle className="h-4 w-4 text-amber-500" />}
            title={t('endDialog.summary.openIssues')}
            items={summary.openIssues}
            emptyMessage={t('endDialog.summary.openIssuesEmpty')}
          />
        </div>
      ) : (
        <div className="flex flex-col items-center justify-center py-12 text-center">
          <Sparkles className="mb-3 h-8 w-8 text-[var(--color-text-tertiary)]" />
          <p className="text-sm font-medium text-[var(--color-text-primary)]">
            {t('endDialog.summary.noSummary')}
          </p>
          <p className="mt-1 text-xs text-[var(--color-text-tertiary)]">
            {t('endDialog.summary.noSummaryHint')}
          </p>
        </div>
      )}
    </Tabs.Content>
  );
}

// ─── Internal helper ─────────────────────────────────────────────────────────

interface SummarySectionProps {
  icon: React.ReactNode;
  title: string;
  items: string[];
  emptyMessage: string;
}

function SummarySection({ icon, title, items, emptyMessage }: SummarySectionProps) {
  return (
    <div>
      <div className="mb-2 flex items-center gap-2">
        {icon}
        <h3 className="text-sm font-semibold text-[var(--color-text-primary)]">{title}</h3>
        <span className="rounded-full bg-[var(--color-surface-raised)] px-1.5 py-0.5 text-[10px] font-semibold tabular-nums text-[var(--color-text-secondary)]">
          {items.length}
        </span>
      </div>
      {items.length > 0 ? (
        <ul className="space-y-1.5">
          {items.map((item, i) => (
            <li
              key={i}
              className="flex items-start gap-2 rounded-md bg-[var(--color-surface-raised)] px-3 py-2 text-sm text-[var(--color-text-primary)]"
            >
              <span className="mt-1.5 h-1.5 w-1.5 flex-shrink-0 rounded-full bg-[var(--color-text-tertiary)]" />
              {item}
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-sm text-[var(--color-text-tertiary)]">{emptyMessage}</p>
      )}
    </div>
  );
}
