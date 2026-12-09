/**
 * MeetingSnapshotDialog — 회의 종료 시점 캔버스 스냅샷 뷰어
 *
 * 회의 히스토리에서 항목 클릭 시 열리며, 해당 시점의 캔버스 상태를
 * 읽기 전용 React Flow 인스턴스로 표시합니다.
 * 스냅샷 로드 중에는 스켈레톤, 실패 시에는 요약(summary) 폴백을 보여줍니다.
 */

import { useState, useEffect, useCallback, memo } from 'react';
import { useTranslation } from 'react-i18next';
import { Dialog, DialogContent, DialogTitle } from '@d-sket/design-system';
import { VisuallyHidden } from '@radix-ui/react-visually-hidden';
import {
  ReactFlow,
  Background,
  Controls,
  MiniMap,
  ReactFlowProvider,
} from '@xyflow/react';
import '@xyflow/react/dist/style.css';
import {
  CheckCircle2,
  ChevronRight,
  ListTodo,
  AlertCircle,
  Clock,
  RefreshCw,
  X,
} from 'lucide-react';
import { cn, getI18nLocale } from '@/lib/utils';
import { Button } from '@d-sket/design-system';
import { useNodeTypes } from '@/contexts/NodeTypesContext';
import { edgeTypes } from '@/components/canvas/edges';
import { meetingHistoryApi, type MeetingHistoryItem, type MeetingSnapshot } from '@/lib/api/meeting';

// ── Sub-components ────────────────────────────────────────────────────────────

function SnapshotSkeleton() {
  const { t } = useTranslation('meeting');
  return (
    <div className="flex h-full items-center justify-center" aria-busy="true" aria-label={t('snapshot.loadingLabel')}>
      <div className="flex flex-col items-center gap-3 text-[var(--color-text-secondary)]">
        <RefreshCw className="h-6 w-6 animate-spin" />
        <span className="text-sm">{t('snapshot.loadingText')}</span>
      </div>
    </div>
  );
}

function SnapshotError({ onRetry }: { onRetry: () => void }) {
  const { t } = useTranslation('meeting');
  return (
    <div className="flex h-full flex-col items-center justify-center gap-3 text-[var(--color-text-secondary)]">
      <AlertCircle className="h-8 w-8 text-error-400 dark:text-error-500" />
      <p className="text-sm">{t('snapshot.errorText')}</p>
      <Button variant="outline" size="sm" onClick={onRetry}>
        {t('snapshot.retry')}
      </Button>
    </div>
  );
}

function SummaryFallback({ item }: { item: MeetingHistoryItem }) {
  const { t } = useTranslation('meeting');
  if (!item.summary) {
    return (
      <div className="flex h-full items-center justify-center text-sm text-[var(--color-text-tertiary)]">
        {t('snapshot.noSummary')}
      </div>
    );
  }
  const { decisions, nextActions, openIssues } = item.summary;

  return (
    <div className="space-y-4 overflow-y-auto p-4">
      {decisions.length > 0 && (
        <section>
          <h4 className="mb-2 flex items-center gap-1.5 text-sm font-semibold text-[var(--color-text-primary)]">
            <CheckCircle2 className="h-4 w-4 text-green-500" />
            {t('snapshot.decisions')}
          </h4>
          <ul className="space-y-1.5">
            {decisions.map((d, i) => (
              <li key={i} className="flex items-start gap-2 text-sm text-[var(--color-text-secondary)]">
                <ChevronRight className="mt-0.5 h-3.5 w-3.5 flex-shrink-0 text-green-400" />
                {d}
              </li>
            ))}
          </ul>
        </section>
      )}
      {nextActions.length > 0 && (
        <section>
          <h4 className="mb-2 flex items-center gap-1.5 text-sm font-semibold text-[var(--color-text-primary)]">
            <ListTodo className="h-4 w-4 text-blue-500" />
            {t('snapshot.nextActions')}
          </h4>
          <ul className="space-y-1.5">
            {nextActions.map((a, i) => (
              <li key={i} className="flex items-start gap-2 text-sm text-[var(--color-text-secondary)]">
                <ChevronRight className="mt-0.5 h-3.5 w-3.5 flex-shrink-0 text-blue-400" />
                {a}
              </li>
            ))}
          </ul>
        </section>
      )}
      {openIssues.length > 0 && (
        <section>
          <h4 className="mb-2 flex items-center gap-1.5 text-sm font-semibold text-[var(--color-text-primary)]">
            <AlertCircle className="h-4 w-4 text-amber-500" />
            {t('snapshot.openIssues')}
          </h4>
          <ul className="space-y-1.5">
            {openIssues.map((issue, i) => (
              <li key={i} className="flex items-start gap-2 text-sm text-[var(--color-text-secondary)]">
                <ChevronRight className="mt-0.5 h-3.5 w-3.5 flex-shrink-0 text-amber-400" />
                {issue}
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}

// ── Component ─────────────────────────────────────────────────────────────────

interface MeetingSnapshotDialogProps {
  item: MeetingHistoryItem;
  onClose: () => void;
}

export const MeetingSnapshotDialog = memo(function MeetingSnapshotDialog({
  item,
  onClose,
}: MeetingSnapshotDialogProps) {
  const { t } = useTranslation('meeting');
  const { nodeTypes } = useNodeTypes(); // #917: Context로 nodeTypes 수신
  const [snapshot, setSnapshot] = useState<MeetingSnapshot | null>(null);
  const [status, setStatus] = useState<'loading' | 'ok' | 'error'>('loading');

  const load = useCallback(() => {
    setStatus('loading');
    meetingHistoryApi
      .getSnapshot(item.sessionId)
      .then((data) => {
        setSnapshot(data);
        setStatus('ok');
      })
      .catch(() => setStatus('error'));
  }, [item.sessionId]);

  // #804: AbortController for cleanup on unmount
  useEffect(() => {
    let cancelled = false;
    setStatus('loading');
    meetingHistoryApi
      .getSnapshot(item.sessionId)
      .then((data) => {
        if (!cancelled) { setSnapshot(data); setStatus('ok'); }
      })
      .catch(() => { if (!cancelled) setStatus('error'); });
    return () => { cancelled = true; };
  }, [item.sessionId]);

  // Format helpers
  const durationMin = Math.floor(item.durationSeconds / 60);
  const durationSec = item.durationSeconds % 60;
  const startDate = new Date(item.startedAt);
  const locale = getI18nLocale();
  const dateLabel = startDate.toLocaleDateString(locale, {
    year: 'numeric',
    month: 'long',
    day: 'numeric',
    weekday: 'short',
  });
  const timeLabel = startDate.toLocaleTimeString(locale, {
    hour: '2-digit',
    minute: '2-digit',
  });

  return (
    /* #840: Radix Dialog for built-in focus trap + Escape key handling */
    <Dialog open onOpenChange={(open) => { if (!open) onClose(); }}>
      <DialogContent
        size="md"
        showCloseButton={false}
        className="max-w-5xl h-[90dvh] p-0"
        data-testid="snapshot-dialog"
      >
      <VisuallyHidden asChild>
        <DialogTitle>Meeting Snapshot</DialogTitle>
      </VisuallyHidden>
      <div className="flex h-full w-full flex-col">
        {/* Header */}
        <div className="flex flex-shrink-0 items-start justify-between border-b border-[var(--color-border)] px-6 py-4">
          <div>
            <h2 className="text-lg font-semibold text-[var(--color-text-primary)]">
              {item.title}
            </h2>
            <div className="mt-1 flex items-center gap-3 text-xs text-[var(--color-text-secondary)]">
              <span>{dateLabel} {timeLabel}</span>
              <span className="flex items-center gap-1">
                <Clock className="h-3 w-3" />
                {durationMin > 0
                  ? t('snapshot.durationFull', { min: durationMin, sec: durationSec })
                  : t('snapshot.durationSec', { count: durationSec })}
              </span>
              <span>{t('snapshot.structuringCount', { count: item.structuringCount })}</span>
              <span>{t('snapshot.creditsUsed', { count: item.creditsUsed })}</span>
            </div>
          </div>
          <button
            onClick={onClose}
            aria-label={t('snapshot.close')}
            className="rounded-lg p-1.5 text-[var(--color-text-secondary)] hover:bg-[var(--color-hover)] transition-colors"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Body — ReactFlow canvas | summary fallback */}
        <div className="flex min-h-0 flex-1 flex-col sm:flex-row">
          {/* Canvas panel */}
          <div className="relative flex-1 overflow-hidden rounded-bl-2xl bg-[var(--color-canvas-bg,var(--color-background))]">
            {status === 'loading' && <SnapshotSkeleton />}
            {status === 'error' && <SnapshotError onRetry={load} />}
            {status === 'ok' && snapshot && (
              <ReactFlowProvider>
                <ReactFlow
                  nodes={snapshot.nodes as Parameters<typeof ReactFlow>[0]['nodes']}
                  edges={snapshot.edges as Parameters<typeof ReactFlow>[0]['edges']}
                  defaultViewport={snapshot.viewport}
                  nodeTypes={nodeTypes}
                  edgeTypes={edgeTypes}
                  nodesDraggable={false}
                  nodesConnectable={false}
                  elementsSelectable={false}
                  panOnDrag
                  zoomOnScroll
                  fitView
                  proOptions={{ hideAttribution: true }}
                >
                  <Background gap={16} size={1} />
                  <Controls showInteractive={false} />
                  <MiniMap nodeStrokeWidth={2} zoomable pannable />
                </ReactFlow>
              </ReactFlowProvider>
            )}
          </div>

          {/* Summary sidebar */}
          {item.summary && (
            <div
              className={cn(
                'w-full sm:w-72 flex-shrink-0 border-t sm:border-t-0 sm:border-l border-[var(--color-border)]',
                'flex flex-col overflow-hidden rounded-br-2xl',
              )}
            >
              <div className="flex-shrink-0 border-b border-[var(--color-border)] px-4 py-3">
                <h3 className="text-sm font-semibold text-[var(--color-text-primary)]">{t('snapshot.aiSummary')}</h3>
              </div>
              <SummaryFallback item={item} />
            </div>
          )}
        </div>
      </div>
      </DialogContent>
    </Dialog>
  );
});

export default MeetingSnapshotDialog;
