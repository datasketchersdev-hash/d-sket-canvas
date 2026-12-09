/**
 * MeetingPanel
 * Integrated side panel showing transcript + controls during an active meeting.
 * Desktop sidebar and mobile meeting sheet.
 */

import * as React from 'react';
import { X, Mic, ChevronDown, ChevronUp, WifiOff } from 'lucide-react';
import { useTranslation } from 'react-i18next';

import { cn, formatSecondsToMMSS } from '@/lib/utils';
import { Button } from '@d-sket/design-system';
import { TranscriptView } from './TranscriptView';
import { RecordingSpeakerControl } from './RecordingSpeakerControl';
import { MeetingCreditIndicator } from './MeetingCreditIndicator';
import { type DecisionTreeStatus, useMeetingPanelVM } from '@/hooks/mvvm/useMeetingPanelVM';

function StatusBadge({ status }: { status: string }) {
  const { t } = useTranslation('meeting');
  type StatusConfig = { label: string; className: string };
  const config: Record<string, StatusConfig> = {
    active: {
      label: t('status.active'),
      className: 'bg-green-100 text-green-700 dark:bg-green-950 dark:text-green-400',
    },
    paused: {
      label: t('status.paused'),
      className: 'bg-amber-100 text-amber-700 dark:bg-amber-950 dark:text-amber-400',
    },
    waiting: {
      label: t('status.waiting'),
      className: 'bg-[var(--color-surface-raised)] text-[var(--color-text-secondary)]',
    },
    ended: {
      label: t('status.ended'),
      className: 'bg-[var(--color-surface-raised)] text-[var(--color-text-tertiary)]',
    },
    idle: {
      label: t('status.idle'),
      className: 'bg-[var(--color-surface-raised)] text-[var(--color-text-tertiary)]',
    },
  };

  const fallback: StatusConfig = {
    label: t('status.idle'),
    className: 'bg-[var(--color-surface-raised)] text-[var(--color-text-tertiary)]',
  };
  const c: StatusConfig = config[status] ?? fallback;

  return (
    <span
      className={cn(
        'rounded-full px-2 py-0.5 text-[11px] font-semibold leading-none',
        c.className
      )}
    >
      {c.label}
    </span>
  );
}

interface MeetingPanelProps {
  className?: string;
  isAgendaVisible?: boolean;
}

export const MeetingPanel = React.memo(function MeetingPanel({ className, isAgendaVisible }: MeetingPanelProps) {
  const { t } = useTranslation('canvas');
  const vm = useMeetingPanelVM();

  if (!vm.isPanelOpen) return null;

  return (
    <aside
      className={cn(
        'hidden md:flex',
        'flex-col w-80 h-full border-l border-[var(--glass-border)]',
        'bg-[var(--glass-bg-panel)] backdrop-blur-xl shadow-xl',
        'animate-in slide-in-from-right duration-300',
        className
      )}
      aria-label="회의 패널"
    >
      {/* WS disconnect/reconnect warning */}
      {vm.hasConnectionWarning && (
        <div
          role="alert"
          className="flex shrink-0 items-center gap-2 border-b border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-700 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-400"
        >
          <WifiOff className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          <span>
            {vm.isReconnecting
              ? t('connection.reconnecting.description')
              : t('connection.disconnected.description')}
          </span>
        </div>
      )}
      <PanelInner
        status={vm.status}
        elapsedSeconds={vm.elapsedSeconds}
        title={vm.title}
        dotVisible={vm.dotVisible}
        interimText={vm.interimText}
        onClose={vm.togglePanel}
        structuringCount={vm.structuringCount}
        transcriptCount={vm.transcriptCount}
        decisionTreeStatus={isAgendaVisible ? undefined : vm.decisionTreeStatus}
      />
    </aside>
  );
});

interface MobileMeetingPanelProps {
  actions: React.ReactNode;
  audioStatusText: string;
  creditsUsed: number;
}

export function MobileMeetingPanel({ actions, audioStatusText, creditsUsed }: MobileMeetingPanelProps) {
  const { t } = useTranslation('meeting');
  const { t: canvasText } = useTranslation('canvas');
  const vm = useMeetingPanelVM();
  const expanded = vm.isPanelOpen;
  const { currentAgenda, openIssueCount, decisionCount, actionCount } = vm.decisionTreeStatus;
  const hasSummary = Boolean(currentAgenda || openIssueCount || decisionCount || actionCount);

  if (!expanded && vm.status !== 'active' && vm.status !== 'paused') return null;

  return (
    <section
      data-testid="mobile-meeting-panel"
      data-mobile-meeting-sheet=""
      aria-label={t('panel.label')}
      className={cn(
        'fixed z-40 flex min-w-0 flex-col overflow-hidden border border-[var(--glass-border)]',
        'bg-[var(--color-surface)] shadow-xl',
        expanded
          ? 'inset-x-0 bottom-0 min-h-[min(11rem,44dvh)] max-h-[min(60dvh,30rem)] rounded-t-2xl border-b-0 pb-[env(safe-area-inset-bottom,0px)]'
          : 'inset-x-3 bottom-[calc(4.75rem+env(safe-area-inset-bottom,0px))] rounded-xl'
      )}
    >
      <header
        className={cn(
          'flex shrink-0 items-center gap-1.5 px-3',
          expanded ? 'border-b border-[var(--color-border)] py-2' : 'min-h-12 pl-3.5 pr-1'
        )}
      >
        <div className="min-w-0 flex-1">
          {expanded && (
            <h2 className="truncate text-sm font-semibold text-[var(--color-text-primary)]" title={vm.title}>
              {vm.title || t('panel.label')}
            </h2>
          )}
          <div className={cn('flex items-center gap-2', expanded && 'mt-1')}>
            <StatusBadge status={vm.status} />
            <time className="text-xs font-medium tabular-nums text-[var(--color-text-secondary)]">
              {formatSecondsToMMSS(vm.elapsedSeconds)}
            </time>
          </div>
        </div>
        {expanded && actions}
        <Button
          variant="ghost"
          size={expanded ? 'icon-sm' : 'sm'}
          className={cn('min-h-11 shrink-0', expanded ? 'min-w-11' : 'gap-1.5 px-2.5')}
          onClick={vm.togglePanel}
          aria-expanded={expanded}
          aria-label={expanded ? t('panel.collapse') : t('panel.openTranscript')}
        >
          {expanded ? (
            <ChevronDown className="h-4 w-4" aria-hidden="true" />
          ) : (
            <>
              {t('panel.openTranscript')}
              <ChevronUp className="h-4 w-4" aria-hidden="true" />
            </>
          )}
        </Button>
      </header>

      {expanded && (
        <>
          {vm.hasConnectionWarning && (
            <div role="alert" className="flex shrink-0 items-center gap-2 border-b border-[var(--color-border)] px-3 py-2 text-xs text-[var(--color-text-secondary)]">
              <WifiOff className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              {canvasText(vm.isReconnecting ? 'connection.reconnecting.description' : 'connection.disconnected.description')}
            </div>
          )}
          {audioStatusText && (
            <p role="status" className="shrink-0 border-b border-[var(--color-border)] px-3 py-2 text-xs text-[var(--color-text-secondary)]">
              {audioStatusText}
            </p>
          )}
          <RecordingSpeakerControl />
          <TranscriptView showInterimStatus className="min-h-0 max-h-none flex-1 overscroll-contain px-3 py-2" />

          {(hasSummary || creditsUsed > 0) && (
            <details className="group max-h-[23dvh] shrink-0 overflow-y-auto overscroll-contain border-t border-[var(--color-border)] px-3">
              <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between gap-2 text-xs font-medium text-[var(--color-text-secondary)] focus-visible:outline focus-visible:outline-offset-[-2px] [&::-webkit-details-marker]:hidden">
                {t('panel.details')}
                <ChevronDown className="h-4 w-4 shrink-0 group-open:rotate-180" aria-hidden="true" />
              </summary>
              <div className="space-y-3 pb-3">
                {hasSummary && (
                  <div className="space-y-1">
                    {currentAgenda && <p className="text-sm font-medium text-[var(--color-text-primary)]">{currentAgenda}</p>}
                    <p className="flex flex-wrap gap-x-3 gap-y-1 text-xs text-[var(--color-text-secondary)]">
                      <span>{t('panel.issues', { count: openIssueCount })}</span>
                      <span>{t('panel.decisions', { count: decisionCount })}</span>
                      <span>{t('panel.actions', { count: actionCount })}</span>
                    </p>
                  </div>
                )}
                {creditsUsed > 0 && <MeetingCreditIndicator />}
              </div>
            </details>
          )}
        </>
      )}
    </section>
  );
}

// ─── Internal panel content ──────────────────────────────────────────────────

interface PanelInnerProps {
  status: string;
  elapsedSeconds: number;
  title: string;
  dotVisible: boolean;
  onClose: () => void;
  structuringCount: number;
  transcriptCount: number;
  interimText: string;
  decisionTreeStatus?: DecisionTreeStatus;
}

function PanelInner({
  status,
  elapsedSeconds,
  title,
  dotVisible,
  onClose,
  structuringCount,
  transcriptCount,
  interimText,
  decisionTreeStatus,
}: PanelInnerProps) {
  const { t } = useTranslation('canvas');
  const isWaiting =
    status === 'waiting' || (status === 'active' && transcriptCount === 0 && !interimText);
  return (
    <>
      {/* Header */}
      <div
        className="flex flex-shrink-0 items-center gap-3 border-b border-[var(--glass-border)] px-4 py-3"
      >
        {/* Recording dot + mic */}
        <div className="flex flex-shrink-0 items-center gap-1">
          <div
            className={cn(
              'h-2 w-2 rounded-full bg-red-500 transition-opacity duration-300',
              status === 'active'
                ? dotVisible
                  ? 'opacity-100'
                  : 'opacity-20'
                : 'opacity-30'
            )}
          />
          <Mic className="h-3.5 w-3.5 text-[var(--color-text-tertiary)]" />
        </div>

        {/* Title + timer */}
        <div className="min-w-0 flex-1">
          <p
            className="truncate text-sm font-medium text-[var(--color-text-primary)]"
            title={title}
          >
            {title || '회의'}
          </p>
          <div className="mt-0.5 flex items-center gap-2">
            <span className="font-mono text-xs tabular-nums text-[var(--color-text-secondary)]">
              {formatSecondsToMMSS(elapsedSeconds)}
            </span>
            <StatusBadge status={status} />
          </div>
        </div>

        {/* Close button */}
        <Button
          variant="ghost"
          size="icon-sm"
          onClick={onClose}
          aria-label="패널 닫기"
          className="flex-shrink-0"
        >
          <X className="h-4 w-4" />
        </Button>
      </div>

      {decisionTreeStatus && <DecisionTreeStatusStrip status={decisionTreeStatus} />}
      <RecordingSpeakerControl />

      {/* Transcript area — fills available space */}
      <div className="min-h-0 flex-1 overflow-hidden px-4 py-3">
        {isWaiting ? (
          <div className="flex flex-col items-center justify-center h-full gap-3 text-center" role="status" aria-live="polite">
            <div className="space-y-2 w-full max-w-[200px]">
              <div className="h-3 rounded-full bg-[var(--color-border)] animate-pulse" />
              <div className="h-3 rounded-full bg-[var(--color-border)] animate-pulse w-4/5 mx-auto" />
              <div className="h-3 rounded-full bg-[var(--color-border)] animate-pulse w-3/5 mx-auto" />
            </div>
            <p className="text-xs text-[var(--color-text-tertiary)]">
              {t('meeting.transcript.waiting')}
            </p>
          </div>
        ) : (
          <TranscriptView className="max-h-full" />
        )}
      </div>

      {/* #72: Structuring counter */}
      {structuringCount > 0 && (status === 'active' || status === 'paused') && (
        <div className="flex-shrink-0 border-t border-[var(--glass-border)] px-4 py-2">
          <div className="flex items-center gap-2 text-xs text-[var(--color-text-secondary)]">
            <span className="inline-block h-1.5 w-1.5 rounded-full bg-primary-500 animate-pulse" />
            <span>AI가 <span className="font-semibold text-primary-500">{structuringCount}</span>번째 구조화 완료</span>
          </div>
        </div>
      )}

      {/* Footer: credit indicator */}
      <div className="flex-shrink-0 border-t border-[var(--color-border)] px-4 py-3">
        <MeetingCreditIndicator />
      </div>
    </>
  );
}

function DecisionTreeStatusStrip({ status }: { status: DecisionTreeStatus }) {
  const items = [
    {
      label: '현재 안건',
      value: status.currentAgenda ?? '미정',
      className: 'col-span-3',
      valueClassName: 'truncate',
    },
    {
      label: '열린 논점',
      value: String(status.openIssueCount),
    },
    {
      label: '결정',
      value: String(status.decisionCount),
    },
    {
      label: '액션',
      value: String(status.actionCount),
    },
  ];

  return (
    <div
      className="grid shrink-0 grid-cols-3 gap-2 border-b border-[var(--glass-border)] px-4 py-3"
      aria-label="회의 결정트리 상태"
    >
      {items.map((item) => (
        <div
          key={item.label}
          className={cn(
            'min-w-0 rounded-md border border-[var(--glass-border)] bg-surface-raised/60 px-2.5 py-2',
            item.className
          )}
        >
          <div className="text-[10px] font-medium leading-none text-[var(--color-text-tertiary)]">
            {item.label}
          </div>
          <div
            className={cn(
              'mt-1 text-sm font-semibold leading-tight text-[var(--color-text-primary)]',
              item.valueClassName
            )}
            title={item.value}
          >
            {item.value}
          </div>
        </div>
      ))}
    </div>
  );
}
