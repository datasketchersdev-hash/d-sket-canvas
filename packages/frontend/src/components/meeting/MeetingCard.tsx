/**
 * MeetingCard — 단일 회의 히스토리 항목 카드
 *
 * 클릭으로 확장되며, 구조화 타임라인 / AI 요약 / 트랜스크립트 / 녹음 재생을 포함합니다.
 */

import React, { useState, useCallback, memo } from 'react';
import { useTranslation } from 'react-i18next';
import {
  Clock,
  Mic,
  ChevronDown,
  ChevronRight,
  CheckCircle2,
  ListTodo,
  AlertCircle,
  PlayCircle,
  Cpu,
  Download,
} from 'lucide-react';
import { cn } from '@/lib/utils';
import { Button, Badge } from '@d-sket/design-system';
import {
  meetingHistoryApi,
  meetingRecordingApi,
  type MeetingHistoryItem,
  type MeetingTranscriptItem,
} from '@/lib/api/meeting';
import { AudioPlayer } from './AudioPlayer';
import { StructuringTimeline } from './StructuringTimeline';
import { formatDuration, formatTime, formatOffsetMs } from './meetingFormatters';

// ── Transcripts Section ───────────────────────────────────────────────────────

function TranscriptsSection({ sessionId }: { sessionId: string }) {
  const { t } = useTranslation('meeting');
  const [open, setOpen] = useState(false);
  const [transcripts, setTranscripts] = useState<MeetingTranscriptItem[] | null>(null);
  const [status, setStatus] = useState<'idle' | 'loading' | 'ok' | 'error'>('idle');

  // #802: Cancellation flag for cleanup
  const cancelledRef = React.useRef(false);
  React.useEffect(() => () => { cancelledRef.current = true; }, []);

  const load = useCallback(() => {
    cancelledRef.current = false;
    setStatus('loading');
    meetingHistoryApi
      .getTranscripts(sessionId)
      .then((data) => {
        if (!cancelledRef.current) { setTranscripts(data); setStatus('ok'); }
      })
      .catch(() => { if (!cancelledRef.current) setStatus('error'); });
  }, [sessionId]);

  const handleToggle = () => {
    if (!open && status === 'idle') load();
    setOpen((v) => !v);
  };

  return (
    <div className="mt-3">
      <button
        onClick={handleToggle}
        className="flex items-center gap-1.5 text-xs font-medium text-[var(--color-text-secondary)] hover:text-[var(--color-text-primary)] transition-colors"
        aria-expanded={open}
        aria-label={t('history.viewTranscript')}
      >
        <Mic className="h-3 w-3" />
        {t('history.viewTranscript')}
        {open ? <ChevronDown className="h-3 w-3" /> : <ChevronRight className="h-3 w-3" />}
      </button>

      {open && (
        <div className="mt-2 max-h-48 overflow-y-auto rounded-lg border border-[var(--color-border)] bg-[var(--color-background)] p-2">
          {status === 'loading' && (
            <p className="py-4 text-center text-xs text-[var(--color-text-tertiary)]">{t('history.transcriptLoading')}</p>
          )}
          {status === 'error' && (
            <div className="flex flex-col items-center gap-2 py-4">
              <p className="text-xs text-[var(--color-text-tertiary)]">{t('history.transcriptError')}</p>
              <button type="button" onClick={load} className="text-xs text-[var(--color-text-primary)] hover:underline">{t('history.transcriptRetry')}</button>
            </div>
          )}
          {status === 'ok' && transcripts && transcripts.length === 0 && (
            <p className="py-4 text-center text-xs text-[var(--color-text-tertiary)]">{t('history.transcriptEmpty')}</p>
          )}
          {status === 'ok' && transcripts && transcripts.length > 0 && (
            <ul className="space-y-2">
              {transcripts.map((t) => (
                <li key={t.id} className="flex items-start gap-2">
                  <span className="shrink-0 font-mono text-[10px] text-[var(--color-text-tertiary)] mt-0.5">
                    {formatOffsetMs(t.startMs)}
                  </span>
                  <div className="min-w-0 flex-1">
                    {t.speakerName && (
                      <span
                        className="text-[10px] font-medium"
                        style={{ color: t.speakerColor ?? 'var(--color-text-secondary)' }}
                      >
                        {t.speakerName}{' '}
                      </span>
                    )}
                    <span className="text-xs text-[var(--color-text-primary)]">{t.text}</span>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}

// ── Recording Player Section ──────────────────────────────────────────────────

function RecordingSection({ sessionId }: { sessionId: string }) {
  const { t } = useTranslation('meeting');
  const [audioUrl, setAudioUrl] = useState<string | null>(null);
  const [transcripts, setTranscripts] = useState<MeetingTranscriptItem[]>([]);
  const [loadStatus, setLoadStatus] = useState<'idle' | 'loading' | 'ok' | 'none' | 'error'>('idle');

  const handleLoad = useCallback(async () => {
    setLoadStatus('loading');
    try {
      const [{ url }, txItems] = await Promise.all([
        meetingRecordingApi.getRecordingUrl(sessionId),
        meetingHistoryApi.getTranscripts(sessionId).catch(() => []),
      ]);
      setAudioUrl(url);
      setTranscripts(txItems);
      setLoadStatus('ok');
    } catch {
      setLoadStatus('none');
    }
  }, [sessionId]);

  if (loadStatus === 'idle') {
    return (
      <button
        onClick={() => { void handleLoad(); }}
        className="flex items-center gap-1.5 text-xs font-medium text-[var(--color-text-secondary)] hover:text-[var(--color-text-primary)] transition-colors"
        aria-label={t('history.playRecording')}
      >
        <PlayCircle className="h-3.5 w-3.5 text-primary-500" />
        {t('history.playRecording')}
      </button>
    );
  }

  if (loadStatus === 'loading') {
    return (
      <p className="text-xs text-[var(--color-text-tertiary)]">{t('history.recordingLoading')}</p>
    );
  }

  if (loadStatus === 'none' || loadStatus === 'error') {
    return (
      <p className="text-xs text-[var(--color-text-tertiary)]">{t('history.recordingNone')}</p>
    );
  }

  if (!audioUrl) {
    return (
      <p className="text-xs text-[var(--color-text-tertiary)]">{t('history.recordingNone')}</p>
    );
  }

  return (
    <AudioPlayer
      audioUrl={audioUrl}
      transcripts={transcripts}
    />
  );
}

// ── Meeting Card ──────────────────────────────────────────────────────────────

export interface MeetingCardProps {
  item: MeetingHistoryItem;
  onViewSnapshot: (item: MeetingHistoryItem) => void;
}

export const MeetingCard = memo(function MeetingCard({ item, onViewSnapshot }: MeetingCardProps) {
  const { t } = useTranslation('meeting');
  const [expanded, setExpanded] = useState(false);
  const [markdownStatus, setMarkdownStatus] = useState<'idle' | 'loading' | 'error'>('idle');

  const decisions = item.summary?.decisions ?? [];
  const nextActions = item.summary?.nextActions ?? [];
  const openIssues = item.summary?.openIssues ?? [];
  const hasDecisions = decisions.length > 0;
  const hasNextActions = nextActions.length > 0;
  const hasOpenIssues = openIssues.length > 0;
  const hasSummary      = hasDecisions || hasNextActions || hasOpenIssues;

  const handleMarkdownDownload = useCallback(async () => {
    setMarkdownStatus('loading');
    try {
      await meetingHistoryApi.downloadMarkdown(item);
      setMarkdownStatus('idle');
    } catch {
      setMarkdownStatus('error');
    }
  }, [item]);

  return (
    <div
      className={cn(
        'rounded-xl border bg-[var(--glass-bg-panel)] backdrop-blur-lg transition-shadow',
        'hover:shadow-md',
        item.status === 'aborted'
          ? 'border-[var(--color-border)] opacity-70'
          : 'border-[var(--color-border)]',
      )}
      data-testid={`meeting-card-${item.sessionId}`}
    >
      {/* Card header — always visible */}
      <button
        className="flex w-full items-start gap-3 p-4 text-left"
        onClick={() => setExpanded((v) => !v)}
        aria-expanded={expanded}
        aria-label={t('history.meetingDetail', { title: item.title })}
      >
        {/* Status icon */}
        <div
          className={cn(
            'mt-0.5 flex h-8 w-8 flex-shrink-0 items-center justify-center rounded-full',
            item.status === 'completed'
              ? 'bg-primary-100 dark:bg-primary-900/30 text-primary-600 dark:text-primary-400'
              : 'bg-gray-100 dark:bg-gray-800 text-gray-400 dark:text-gray-500',
          )}
          aria-hidden="true"
        >
          <Mic className="h-4 w-4" />
        </div>

        <div className="min-w-0 flex-1">
          {/* Title + status badge */}
          <div className="flex items-center gap-2">
            <span className="truncate font-medium text-[var(--color-text-primary)]">
              {item.title}
            </span>
            {item.status === 'aborted' && (
              <Badge variant="outline" size="sm" className="flex-shrink-0 text-gray-400">
                {t('history.aborted')}
              </Badge>
            )}
          </div>

          {/* Meta row */}
          <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-0.5 text-xs text-[var(--color-text-secondary)]">
            <span className="flex items-center gap-1">
              <Clock className="h-3 w-3" />
              {formatTime(item.startedAt)}
            </span>
            <span>{formatDuration(item.durationSeconds)}</span>
            {item.structuringCount > 0 && (
              <span className="flex items-center gap-1">
                <Cpu className="h-3 w-3" />
                {t('history.structuringCount', { count: item.structuringCount })}
              </span>
            )}
          </div>

          {/* Summary preview badges */}
          {hasSummary && (
            <div className="mt-2 flex flex-wrap gap-1.5">
              {hasDecisions && (
                <span className="inline-flex items-center gap-1 rounded-full bg-green-50 dark:bg-green-900/30 px-2 py-0.5 text-[11px] font-medium text-green-700 dark:text-green-300">
                  <CheckCircle2 className="h-2.5 w-2.5" />
                  {t('history.decisionsCount', { count: decisions.length })}
                </span>
              )}
              {hasNextActions && (
                <span className="inline-flex items-center gap-1 rounded-full bg-blue-50 dark:bg-blue-900/30 px-2 py-0.5 text-[11px] font-medium text-blue-700 dark:text-blue-300">
                  <ListTodo className="h-2.5 w-2.5" />
                  {t('history.nextActionsCount', { count: nextActions.length })}
                </span>
              )}
              {hasOpenIssues && (
                <span className="inline-flex items-center gap-1 rounded-full bg-amber-50 dark:bg-amber-900/30 px-2 py-0.5 text-[11px] font-medium text-amber-700 dark:text-amber-300">
                  <AlertCircle className="h-2.5 w-2.5" />
                  {t('history.openIssuesCount', { count: openIssues.length })}
                </span>
              )}
            </div>
          )}
        </div>

        {/* Expand chevron */}
        <div className="ml-1 flex-shrink-0 text-[var(--color-text-tertiary)]" aria-hidden="true">
          {expanded ? <ChevronDown className="h-4 w-4" /> : <ChevronRight className="h-4 w-4" />}
        </div>
      </button>

      {/* Expanded content */}
      {expanded && (
        <div className="border-t border-[var(--color-border)] px-4 pb-4 pt-3">
          {/* Structuring event mini-timeline */}
          <StructuringTimeline
            sessionId={item.sessionId}
            startedAt={item.startedAt}
            durationSeconds={item.durationSeconds}
          />

          {/* Summary detail */}
          {hasSummary && (
            <div className="mt-3 space-y-3">
              {hasDecisions && (
                <div>
                  <h4 className="mb-1.5 flex items-center gap-1.5 text-xs font-semibold text-[var(--color-text-secondary)]">
                    <CheckCircle2 className="h-3.5 w-3.5 text-green-500" />
                    {t('history.decisions')}
                  </h4>
                  <ul className="space-y-1 pl-5">
                    {decisions.map((d, i) => (
                      <li key={i} className="list-disc text-xs text-[var(--color-text-secondary)]">
                        {d}
                      </li>
                    ))}
                  </ul>
                </div>
              )}
              {hasNextActions && (
                <div>
                  <h4 className="mb-1.5 flex items-center gap-1.5 text-xs font-semibold text-[var(--color-text-secondary)]">
                    <ListTodo className="h-3.5 w-3.5 text-blue-500" />
                    {t('history.nextActions')}
                  </h4>
                  <ul className="space-y-1 pl-5">
                    {nextActions.map((a, i) => (
                      <li key={i} className="list-disc text-xs text-[var(--color-text-secondary)]">
                        {a}
                      </li>
                    ))}
                  </ul>
                </div>
              )}
              {hasOpenIssues && (
                <div>
                  <h4 className="mb-1.5 flex items-center gap-1.5 text-xs font-semibold text-[var(--color-text-secondary)]">
                    <AlertCircle className="h-3.5 w-3.5 text-amber-500" />
                    {t('history.openIssues')}
                  </h4>
                  <ul className="space-y-1 pl-5">
                    {openIssues.map((issue, i) => (
                      <li key={i} className="list-disc text-xs text-[var(--color-text-secondary)]">
                        {issue}
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </div>
          )}

          {/* Transcripts section */}
          <TranscriptsSection sessionId={item.sessionId} />

          {/* Recording player */}
          {item.status === 'completed' && (
            <div className="mt-3">
              <RecordingSection sessionId={item.sessionId} />
            </div>
          )}

          {/* Actions */}
          <div className="mt-4 flex gap-2">
            <Button
              variant="outline"
              size="sm"
              className="flex-1"
              onClick={() => { void handleMarkdownDownload(); }}
              disabled={markdownStatus === 'loading'}
              aria-label={t('history.downloadMarkdown')}
            >
              <Download className="mr-1.5 h-3.5 w-3.5" />
              {markdownStatus === 'loading'
                ? t('history.downloadMarkdownLoading')
                : t('history.downloadMarkdown')}
            </Button>
            <Button
              variant="outline"
              size="sm"
              className="flex-1"
              onClick={() => onViewSnapshot(item)}
              disabled={!item.snapshotVersion}
              title={item.snapshotVersion ? undefined : t('history.noSnapshot')}
            >
              {t('history.viewSnapshot')}
            </Button>
          </div>
          {markdownStatus === 'error' && (
            <p className="mt-2 text-xs text-red-500">{t('history.downloadMarkdownError')}</p>
          )}
        </div>
      )}
    </div>
  );
});
