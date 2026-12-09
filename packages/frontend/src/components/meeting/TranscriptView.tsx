/**
 * TranscriptView
 * Real-time transcript display with speaker colors, timestamps, and auto-scroll
 */

import * as React from 'react';
import { useTranslation } from 'react-i18next';

import { cn } from '@/lib/utils';
import { useMeetingStateVM, type TranscriptEntry } from '@/hooks/mvvm/useMeetingStateVM';

function formatTimestamp(ms: number): string {
  const totalSeconds = Math.floor(ms / 1000);
  const m = Math.floor(totalSeconds / 60);
  const s = totalSeconds % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

/** #50: Speaker diarization color palette — light / dark 쌍 */
const SPEAKER_COLORS_LIGHT = [
  '#2563eb', // blue-600
  '#16a34a', // green-600
  '#ea580c', // orange-600
  '#9333ea', // purple-600
  '#db2777', // pink-600
  '#0891b2', // cyan-600
  '#ca8a04', // yellow-600
  '#dc2626', // red-600
];

const SPEAKER_COLORS_DARK = [
  '#60a5fa', // blue-400
  '#4ade80', // green-400
  '#fb923c', // orange-400
  '#c084fc', // purple-400
  '#f472b6', // pink-400
  '#22d3ee', // cyan-400
  '#facc15', // yellow-400
  '#f87171', // red-400
];

function getSpeakerColor(speakerId?: string | null, isDark = false): string {
  const palette = isDark ? SPEAKER_COLORS_DARK : SPEAKER_COLORS_LIGHT;
  if (!speakerId) return 'var(--color-border)';
  const num = parseInt(speakerId.replace(/\D/g, ''), 10);
  if (isNaN(num)) return palette[0] ?? 'var(--color-border)';
  return palette[(num - 1) % palette.length] ?? 'var(--color-border)';
}

interface TranscriptItemProps {
  entry: TranscriptEntry;
}

function TranscriptItem({ entry }: TranscriptItemProps) {
  // 다크모드 여부를 CSS 미디어 쿼리로 감지
  const isDark =
    typeof window !== 'undefined' &&
    window.matchMedia('(prefers-color-scheme: dark)').matches;

  const resolvedColor =
    entry.speakerColor ?? getSpeakerColor(entry.speakerId, isDark);

  return (
    <div
      className="grid grid-cols-[3rem_1fr] gap-3 py-1.5 pl-3"
      style={{
        borderLeft: `3px solid ${resolvedColor}`,
      }}
    >
      {/* Timestamp — fixed width column, no overlap (#73 Bug4) */}
      <span className="font-mono text-[11px] leading-5 text-[var(--color-text-tertiary)] tabular-nums text-right">
        {formatTimestamp(entry.startMs)}
      </span>

      <div className="min-w-0">
        {/* Speaker badge */}
        {entry.speakerName && (
          <span
            className="mb-0.5 mr-1 inline-block rounded px-1 py-0.5 text-[10px] font-semibold leading-none"
            style={{
              backgroundColor: `${resolvedColor}22`,
              color: resolvedColor,
            }}
          >
            {entry.speakerName}
          </span>
        )}

        {/* Text */}
        <span className="text-sm leading-relaxed text-[var(--color-text-primary)]">
          {entry.text}
        </span>
      </div>
    </div>
  );
}

interface TranscriptViewProps {
  className?: string;
  /** Override transcripts (used in MeetingEndDialog to show all transcripts) */
  transcripts?: TranscriptEntry[];
  /** Hide the interim text row */
  hideInterim?: boolean;
  showInterimStatus?: boolean;
}

export function TranscriptView({
  className, transcripts: transcriptsProp, hideInterim = false, showInterimStatus = false,
}: TranscriptViewProps) {
  const { t } = useTranslation('meeting');
  const { transcripts: storeTranscripts, interimText } = useMeetingStateVM();

  const transcripts = transcriptsProp ?? storeTranscripts;

  const scrollRef = React.useRef<HTMLDivElement>(null);

  // Scroll only the transcript. scrollIntoView can move the editor document too.
  React.useEffect(() => {
    const transcript = scrollRef.current;
    if (!transcript || transcript.scrollHeight <= transcript.clientHeight) return;
    transcript.scrollTo({ top: transcript.scrollHeight, behavior: 'smooth' });
  }, [transcripts.length, interimText]);

  const isEmpty = transcripts.length === 0 && !interimText;

  return (
    <div
      ref={scrollRef}
      className={cn(
        'flex max-h-[300px] flex-col gap-0 overflow-y-auto',
        'scrollbar-thin scrollbar-track-transparent scrollbar-thumb-[var(--color-border)]',
        className
      )}
      aria-live="polite"
      aria-relevant="additions"
    >
      {isEmpty && !hideInterim ? (
        <div className="flex items-center justify-center py-8 text-center">
          <p className="text-sm text-[var(--color-text-tertiary)]">
            {t('transcript.empty')}
          </p>
        </div>
      ) : (
        <>
          {transcripts.map((entry) => (
            <TranscriptItem key={entry.id} entry={entry} />
          ))}

          {/* Interim text (in-progress speech recognition) — #72: visual enhancement */}
          {!hideInterim && interimText && (
            <div className={cn(
              'grid grid-cols-[3rem_1fr] gap-3 border-l-[3px] py-1.5 pl-3',
              showInterimStatus
                ? 'border-[var(--color-border-strong)] bg-[var(--color-surface-raised)]'
                : 'animate-pulse border-primary-400/60 bg-primary-50/30 dark:bg-primary-950/20'
            )}>
              <span className={cn(
                'text-right text-[11px] leading-5',
                showInterimStatus ? 'text-[var(--color-text-secondary)]' : 'font-mono tabular-nums text-primary-400'
              )}>
                {showInterimStatus ? t('transcript.recognizing') : '●'}
              </span>
              <span className={cn(
                'min-w-0 text-sm leading-relaxed',
                showInterimStatus ? 'text-[var(--color-text-secondary)]' : 'italic text-primary-600 dark:text-primary-300'
              )}>
                {interimText}
              </span>
            </div>
          )}
        </>
      )}

    </div>
  );
}
