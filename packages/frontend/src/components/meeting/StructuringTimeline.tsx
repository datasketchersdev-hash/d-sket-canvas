/**
 * StructuringTimeline — 구조화 이벤트 인라인 미니 타임라인
 *
 * 회의 중 발생한 AI 구조화 이벤트를 타임라인 바 + 목록으로 표시합니다.
 */

import { useState, useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import { Cpu } from 'lucide-react';
import { meetingHistoryApi, type MeetingStructuringEvent } from '@/lib/api/meeting';
import { formatOffsetMs, formatTime } from './meetingFormatters';

interface StructuringTimelineProps {
  sessionId: string;
  startedAt: string;
  durationSeconds: number;
}

function getTimelineEntry(event: MeetingStructuringEvent, startedAtMs: number) {
  const eventTimeMs = Date.parse(event.createdAt ?? '');
  const elapsedMs = eventTimeMs - startedAtMs;
  const savedOffset = event.result === undefined ? event.offsetMs : undefined;
  let offsetMs = Number.isFinite(elapsedMs) && elapsedMs >= 0 ? elapsedMs : undefined;
  if (savedOffset !== undefined && Number.isFinite(savedOffset) && savedOffset >= 0) offsetMs = savedOffset;

  let timeLabel = '—';
  if (offsetMs !== undefined) timeLabel = formatOffsetMs(offsetMs);
  else if (event.createdAt && Number.isFinite(eventTimeMs)) timeLabel = formatTime(event.createdAt);

  return {
    id: event.id,
    offsetMs,
    timeLabel,
    added: event.result === undefined
      ? event.addedNodeCount ?? 0
      : event.result.additions?.filter(({ type }) => type === 'node').length ?? 0,
    modified: event.result === undefined ? event.modifiedNodeCount ?? 0 : event.result.modifications?.length ?? 0,
    removed: event.result === undefined ? event.removedNodeCount ?? 0 : event.result.removals?.length ?? 0,
  };
}

export function StructuringTimeline({ sessionId, startedAt, durationSeconds }: StructuringTimelineProps) {
  const { t } = useTranslation('meeting');
  const [events, setEvents] = useState<MeetingStructuringEvent[] | null>(null);

  // #802: Cleanup on unmount
  useEffect(() => {
    let cancelled = false;
    setEvents(null);
    meetingHistoryApi
      .getStructuringRuns(sessionId)
      .then((data) => { if (!cancelled) setEvents(data); })
      .catch(() => { if (!cancelled) setEvents([]); });
    return () => { cancelled = true; };
  }, [sessionId]);

  if (!events) {
    return (
      <div className="mt-2 h-6 animate-pulse rounded bg-[var(--color-border)]" />
    );
  }
  if (events.length === 0) return null;

  const totalMs = durationSeconds * 1000;
  const startedAtMs = Date.parse(startedAt);
  const entries = events.map((event) => {
    const entry = getTimelineEntry(event, startedAtMs);
    const summary = [
      entry.added > 0 ? t('history.nodesAdded', { count: entry.added }) : '',
      entry.modified > 0 ? t('history.nodesModified', { count: entry.modified }) : '',
      entry.removed > 0 ? t('history.nodesRemoved', { count: entry.removed }) : '',
    ].filter(Boolean).join(' ');
    return { ...entry, summary };
  });
  const showMarkers = totalMs > 0 && entries.some(({ offsetMs }) => offsetMs !== undefined);

  return (
    <div className="mt-3">
      <p className="mb-1.5 text-xs text-[var(--color-text-tertiary)]">{t('history.structuringEvents')}</p>
      {/* Timeline bar */}
      {showMarkers && (
        <div className="relative h-1.5 w-full rounded-full bg-[var(--color-border)]">
          {entries.map(({ id, offsetMs, timeLabel, summary }) => offsetMs !== undefined && (
            <div
              key={id}
              title={summary ? `${timeLabel} — ${summary}` : timeLabel}
              className="absolute top-1/2 h-3 w-1 -translate-y-1/2 rounded-full bg-primary-500"
              style={{ left: `${Math.min((offsetMs / totalMs) * 100, 99)}%` }}
            />
          ))}
        </div>
      )}
      {/* Event list */}
      <ul className="mt-2 space-y-1">
        {entries.map(({ id, timeLabel, summary }) => (
          <li key={id} className="flex items-center gap-2 text-xs text-[var(--color-text-secondary)]">
            <Cpu className="h-3 w-3 flex-shrink-0 text-primary-400" />
            <span className="font-mono text-[10px] text-[var(--color-text-tertiary)]">
              {timeLabel}
            </span>
            {summary && <span>{summary}</span>}
          </li>
        ))}
      </ul>
    </div>
  );
}
