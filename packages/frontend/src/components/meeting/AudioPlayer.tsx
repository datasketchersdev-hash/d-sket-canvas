/**
 * AudioPlayer
 * 회의 녹음 오디오 재생 UI
 * - 재생/일시정지, 시크바, 시간 표시
 * - currentTime 기반 전사본 하이라이트 싱크
 * - 전사본 텍스트 클릭 → 해당 시점으로 이동
 */

import * as React from 'react';
import { Play, Pause, AlertCircle } from 'lucide-react';
import { Button } from '@d-sket/design-system';
import { useTranslation } from 'react-i18next';
import { cn } from '@/lib/utils';
import type { MeetingTranscriptItem } from '@/lib/api/meeting';

interface AudioPlayerProps {
  audioUrl: string;
  transcripts?: MeetingTranscriptItem[];
  className?: string;
}

function formatTime(seconds: number): string {
  const m = Math.floor(seconds / 60);
  const s = Math.floor(seconds % 60);
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

export function AudioPlayer({ audioUrl, transcripts = [], className }: AudioPlayerProps) {
  const { t } = useTranslation('meeting');
  const audioRef = React.useRef<HTMLAudioElement>(null);
  const [isPlaying, setIsPlaying] = React.useState(false);
  const [currentTime, setCurrentTime] = React.useState(0);
  const [duration, setDuration] = React.useState(0);
  const [loadError, setLoadError] = React.useState(false);
  const transcriptListRef = React.useRef<HTMLDivElement>(null);

  const handlePlayPause = React.useCallback(() => {
    const audio = audioRef.current;
    if (!audio) return;
    if (isPlaying) {
      audio.pause();
    } else {
      void audio.play();
    }
  }, [isPlaying]);

  const handleSeek = React.useCallback((e: React.ChangeEvent<HTMLInputElement>) => {
    const audio = audioRef.current;
    if (!audio) return;
    const time = Number(e.target.value);
    audio.currentTime = time;
    setCurrentTime(time);
  }, []);

  /** 전사본 클릭 시 해당 시점으로 이동 + 재생 */
  const seekToMs = React.useCallback((ms: number) => {
    const audio = audioRef.current;
    if (!audio) return;
    audio.currentTime = ms / 1000;
    setCurrentTime(ms / 1000);
    void audio.play();
  }, []);

  // 현재 재생 위치에 해당하는 전사본 인덱스
  const currentMs = currentTime * 1000;
  const activeIndex = React.useMemo(() => {
    let idx = -1;
    for (let i = 0; i < transcripts.length; i++) {
      const t = transcripts[i]!;
      if (t.startMs <= currentMs) idx = i;
      else break;
    }
    return idx;
  }, [transcripts, currentMs]);

  // 활성 항목 자동 스크롤
  React.useEffect(() => {
    if (activeIndex < 0 || !transcriptListRef.current) return;
    const el = transcriptListRef.current.querySelector<HTMLElement>(`[data-idx="${activeIndex}"]`);
    el?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  }, [activeIndex]);

  if (loadError) {
    return (
      <div className={cn('flex items-center gap-2 rounded-lg border border-error-200 bg-error-50 dark:bg-error-900/20 p-3 text-xs text-error-600 dark:text-error-400', className)}>
        <AlertCircle className="h-4 w-4 flex-shrink-0" aria-hidden="true" />
        {t('audioPlayer.loadError')}
      </div>
    );
  }

  return (
    <div className={cn('rounded-lg border border-[var(--color-border)] bg-[var(--color-surface)] p-3', className)}>
      {/* Hidden audio element */}
      <audio
        ref={audioRef}
        src={audioUrl}
        preload="metadata"
        onPlay={() => setIsPlaying(true)}
        onPause={() => setIsPlaying(false)}
        onEnded={() => setIsPlaying(false)}
        onTimeUpdate={() => setCurrentTime(audioRef.current?.currentTime ?? 0)}
        onLoadedMetadata={() => setDuration(audioRef.current?.duration ?? 0)}
        onError={() => setLoadError(true)}
      />

      {/* Controls row */}
      <div className="flex items-center gap-3">
        {/* Play/Pause button */}
        <Button
          type="button"
          size="icon"
          onClick={handlePlayPause}
          aria-label={isPlaying ? t('audioPlayer.pause') : t('audioPlayer.play')}
          className="size-11 shrink-0 rounded-full"
        >
          {isPlaying ? <Pause /> : <Play />}
        </Button>

        {/* Seek bar */}
        <input
          type="range"
          min={0}
          max={duration || 0}
          step={0.1}
          value={currentTime}
          onChange={handleSeek}
          aria-label={t('audioPlayer.seekBar')}
          className="h-1.5 flex-1 cursor-pointer appearance-none rounded-full bg-[var(--color-border)] accent-primary-500"
        />

        {/* Time display */}
        <span className="flex-shrink-0 font-mono text-xs tabular-nums text-[var(--color-text-tertiary)]">
          {formatTime(currentTime)} / {formatTime(duration)}
        </span>
      </div>

      {/* Transcript sync list */}
      {transcripts.length > 0 && (
        <div
          ref={transcriptListRef}
          className="mt-3 max-h-40 space-y-0.5 overflow-y-auto"
          role="list"
          aria-label={t('audioPlayer.transcriptTimeline')}
        >
          {transcripts.map((t, i) => (
            <button
              key={t.id}
              type="button"
              data-idx={i}
              onClick={() => seekToMs(t.startMs)}
              role="listitem"
              className={cn(
                'flex w-full items-start gap-2 rounded px-2 py-1 text-left text-xs transition-colors',
                i === activeIndex
                  ? 'bg-[var(--color-button-selected)] text-[color:var(--color-button-selected-foreground)]'
                  : 'text-[var(--color-text-secondary)] hover:bg-[var(--color-hover)]'
              )}
            >
              <span className="flex-shrink-0 font-mono text-[10px] text-[var(--color-text-tertiary)] mt-0.5">
                {String(Math.floor(t.startMs / 60000)).padStart(2, '0')}:
                {String(Math.floor((t.startMs % 60000) / 1000)).padStart(2, '0')}
              </span>
              {t.speakerName && (
                <span
                  className="flex-shrink-0 font-medium text-[10px] mt-0.5"
                  style={{ color: t.speakerColor ?? undefined }}
                >
                  {t.speakerName}
                </span>
              )}
              <span className="min-w-0 flex-1 truncate">{t.text}</span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
