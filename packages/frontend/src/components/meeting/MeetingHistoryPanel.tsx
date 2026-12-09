/**
 * MeetingHistoryPanel — 캔버스 회의 히스토리 타임라인
 *
 * 현재 캔버스에서 진행된 과거 회의를 날짜 기준 최신순 타임라인으로 표시합니다.
 * 회의 항목 클릭 → MeetingSnapshotDialog에서 해당 시점 캔버스 스냅샷 표시.
 *
 * Features:
 *  - 날짜 그룹핑 (오늘 / 이번 주 / 날짜)
 *  - 구조화 이벤트 인라인 미니 타임라인
 *  - AI 요약 결정 사항 미리보기
 *  - 로딩 스켈레톤 / 빈 상태 / 에러 상태
 */

import React, { useState, useEffect, useCallback, memo } from 'react';
import { useTranslation } from 'react-i18next';
import {
  Mic,
  Calendar,
  RefreshCw,
  WifiOff,
  X,
} from 'lucide-react';
import { cn } from '@/lib/utils';
import { Button } from '@d-sket/design-system';
import { meetingHistoryApi, type MeetingHistoryItem } from '@/lib/api/meeting';
import { MeetingSnapshotDialog } from './MeetingSnapshotDialog';
import { HistorySkeleton } from './HistorySkeleton';
import { MeetingCard } from './MeetingCard';
import { dateSectionLabel, dateKey } from './meetingFormatters';

// ── Main panel ────────────────────────────────────────────────────────────────

interface MeetingHistoryPanelProps {
  canvasId: string;
  isOpen: boolean;
  onClose: () => void;
}

export const MeetingHistoryPanel = memo(function MeetingHistoryPanel({
  canvasId,
  isOpen,
  onClose,
}: MeetingHistoryPanelProps) {
  const { t } = useTranslation('meeting');
  const [history, setHistory] = useState<MeetingHistoryItem[]>([]);
  const [fetchStatus, setFetchStatus] = useState<'idle' | 'loading' | 'ok' | 'error'>('idle');
  const [snapshotTarget, setSnapshotTarget] = useState<MeetingHistoryItem | null>(null);

  // #802: Cancellation for main fetch
  const mainCancelRef = React.useRef(false);
  React.useEffect(() => () => { mainCancelRef.current = true; }, []);

  const load = useCallback(() => {
    if (!canvasId) return;
    mainCancelRef.current = false;
    setFetchStatus('loading');
    meetingHistoryApi
      .getHistory(canvasId)
      .then((data) => {
        if (!mainCancelRef.current) { setHistory(data); setFetchStatus('ok'); }
      })
      .catch(() => { if (!mainCancelRef.current) setFetchStatus('error'); });
  }, [canvasId]);

  useEffect(() => {
    if (isOpen) load();
  }, [isOpen, load]);

  // Group items by day
  const grouped = history.reduce<Record<string, MeetingHistoryItem[]>>((acc, item) => {
    const key = dateKey(item.startedAt);
    (acc[key] ??= []).push(item);
    return acc;
  }, {});
  const sortedKeys = Object.keys(grouped).sort((a, b) => b.localeCompare(a));

  if (!isOpen) return null;

  return (
    <>
      {/* Slide-over panel */}
      <div
        className={cn(
          'fixed inset-y-0 right-0 z-40 flex flex-col',
          'w-full max-w-sm',
          'border-l border-[var(--glass-border)] bg-[var(--glass-bg-panel)] backdrop-blur-xl shadow-xl',
          'transition-transform duration-200',
        )}
        data-testid="meeting-history-panel"
      >
        {/* Header */}
        <div className="flex flex-shrink-0 items-center justify-between border-b border-[var(--glass-border)] px-4 py-3">
          <h2 className="flex items-center gap-2 text-base font-semibold text-[var(--color-text-primary)]">
            <Calendar className="h-4 w-4 text-primary-500" />
            {t('history.panelTitle')}
          </h2>
          <div className="flex items-center gap-1">
            <button
              onClick={load}
              disabled={fetchStatus === 'loading'}
              aria-label={t('history.refresh')}
              className="rounded-lg p-1.5 text-[var(--color-text-secondary)] hover:bg-[var(--color-hover)] transition-colors disabled:opacity-40"
            >
              <RefreshCw className={cn('h-4 w-4', fetchStatus === 'loading' && 'animate-spin')} />
            </button>
            <button
              onClick={onClose}
              aria-label={t('history.close')}
              className="rounded-lg p-1.5 text-[var(--color-text-secondary)] hover:bg-[var(--color-hover)] transition-colors"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto">
          {fetchStatus === 'loading' && <HistorySkeleton />}

          {fetchStatus === 'error' && (
            <div className="flex flex-col items-center gap-3 py-16 text-center">
              <WifiOff className="h-8 w-8 text-[var(--color-text-tertiary)]" />
              <p className="text-sm text-[var(--color-text-secondary)]">{t('history.loadError')}</p>
              <Button variant="outline" size="sm" onClick={load}>
                {t('history.retry')}
              </Button>
            </div>
          )}

          {fetchStatus === 'ok' && history.length === 0 && (
            <div className="flex flex-col items-center gap-3 py-16 text-center">
              <Mic className="h-8 w-8 text-[var(--color-text-tertiary)]" />
              <p className="text-sm font-medium text-[var(--color-text-secondary)]">
                {t('history.empty')}
              </p>
              <p className="text-xs text-[var(--color-text-tertiary)]">
                {t('history.emptyHint')}
              </p>
            </div>
          )}

          {fetchStatus === 'ok' && history.length > 0 && (
            <div className="space-y-6 p-4">
              {sortedKeys.map((key) => {
                const items = grouped[key] ?? [];
                const firstItem = items[0];
                if (!firstItem) return null;
                return (
                <section key={key}>
                  {/* Date section header */}
                  <div className="mb-2 flex items-center gap-2">
                    <span className="text-xs font-semibold text-[var(--color-text-tertiary)]">
                      {dateSectionLabel(firstItem.startedAt)}
                    </span>
                    <div className="flex-1 border-t border-[var(--color-border)]" />
                  </div>

                  {/* Meeting cards */}
                  <div className="space-y-2">
                    {items.map((item) => (
                      <MeetingCard
                        key={item.sessionId}
                        item={item}
                        onViewSnapshot={setSnapshotTarget}
                      />
                    ))}
                  </div>
                </section>
                );
              })}
            </div>
          )}
        </div>
      </div>

      {/* Backdrop */}
      <div
        className="fixed inset-0 z-30 "
        onClick={onClose}
        aria-hidden="true"
        data-testid="history-backdrop"
      />

      {/* Snapshot dialog */}
      {snapshotTarget && (
        <MeetingSnapshotDialog
          item={snapshotTarget}
          onClose={() => setSnapshotTarget(null)}
        />
      )}
    </>
  );
});

export default MeetingHistoryPanel;
