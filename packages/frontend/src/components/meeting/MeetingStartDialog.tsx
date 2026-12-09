/**
 * MeetingStartDialog
 * Modal dialog to configure and start a meeting session
 */

import * as React from 'react';
import { Dialog, DialogContent, DialogTitle, DialogClose } from '@d-sket/design-system';
import { X, Mic, Info, AlertTriangle } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import i18next from 'i18next';
import { useState } from 'react';

import { cn } from '@/lib/utils';
import { ApiError } from '@/lib/api/client';
import { useDraggable, DragHandle } from '@/hooks/useDraggable';
import { Button } from '@d-sket/design-system';
import { Label } from '@d-sket/design-system';
import { MEETING_SPEECH_LANGUAGES, useMeetingStartDialogVM } from '@/hooks/mvvm/useMeetingStartDialogVM';
import { MeetingOptions } from './MeetingOptions';
import { SttStatusIndicator } from './SttStatusIndicator';
import type { MeetingSttConnectionState } from '@/hooks/useMeetingSession';

interface MeetingStartDialogProps {
  isOpen: boolean;
  onClose: () => void;
  onStart: (config: {
    title: string;
    language: string;
    transcriptEnabled: boolean;
    summaryEnabled: boolean;
    /** #20: AI mindmap auto-generation during meeting */
    mindmapMode: boolean;
    agendaMode: boolean;
    focusMode: boolean;
    /** #105: 선택된 반복 회의 템플릿 ID */
    templateId?: string;
  }) => void | Promise<void>;
  /** #70: Force-disable summary (e.g., Free plan + no BYOK) */
  summaryDisabled?: boolean;
  /** #70: Reason for summary being disabled */
  summaryDisabledReason?: string;
  sttConnectionState?: MeetingSttConnectionState | undefined;
  isSttConnecting?: boolean;
}

function getTodayTitle(): string {
  const now = new Date();
  const dateStr = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
  const timeStr = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
  return `${i18next.t('meeting:startDialog.titlePrefix')} - ${dateStr} ${timeStr}`;
}

// #823: STT provider instances are now managed by sttProviderRegistry (singleton pattern)

const SUMMARY_CREDIT_COST = 5;

function startErrorKey(error: unknown): string {
  if (error instanceof Error && error.message === 'MEETING_ACTIVE_ON_ANOTHER_CANVAS') return 'startDialog.activeOnAnotherCanvas';
  if (error instanceof ApiError) {
    switch (error.code) {
      case 'BETA_MINUTES_EXHAUSTED': return 'startDialog.betaMinutesExhausted';
      case 'BETA_MEETING_ACTIVE': return 'startDialog.betaMeetingActive';
      case 'BETA_LIVE_CAPACITY': return 'startDialog.betaLiveCapacity';
      case 'BETA_MEETING_LIMIT': return 'startDialog.betaMeetingLimit';
    }
    if (error.status === 403) return 'startDialog.startPermission';
  }
  if ((error instanceof Error && error.message === 'MEETING_ALREADY_ACTIVE') ||
    (error instanceof ApiError && (error.status === 409 ||
      (error.status === 400 && error.message.includes('already has an ongoing meeting session'))))) {
    return 'startDialog.alreadyActive';
  }
  return 'startDialog.startError';
}

export const MeetingStartDialog = React.memo(function MeetingStartDialog({
  isOpen,
  onClose,
  onStart,
  summaryDisabled,
  summaryDisabledReason,
  sttConnectionState,
  isSttConnecting = false,
}: MeetingStartDialogProps) {
  // #986: 드래그 이동
  const { offset, handleProps, setContainerRef } = useDraggable();
  const { t } = useTranslation('canvas');
  const { t: tm, i18n } = useTranslation('meeting');
  const speechLanguageId = React.useId();

  // 모든 상태/효과/스토어는 VM에서 흡수
  const vm = useMeetingStartDialogVM({ isOpen, uiLanguage: i18n.resolvedLanguage ?? i18n.language });
  const {
    title, setTitle, transcriptEnabled, setTranscriptEnabled,
    summaryEnabled, setSummaryEnabled,
    sttSupported, sttUnsupportedReason,
    sttConfigLoading, sttConfigError,
    speechLanguage, selectSpeechLanguage,
    creditBalance, betaEnabled, betaStatusLoading, buildStartPayload,
  } = vm;
  const [isStarting, setIsStarting] = useState(false);
  const [startError, setStartError] = useState<string | null>(null);
  React.useEffect(() => {
    if (!isOpen) setStartError(null);
  }, [isOpen]);
  // STT status is now rendered by SttStatusIndicator in the header
  const isSttStartDisabled = !sttSupported;
  const showLegacyCredits = !betaEnabled && !betaStatusLoading;
  const insufficientCredits = showLegacyCredits && summaryEnabled && !summaryDisabled && (creditBalance ?? 0) < SUMMARY_CREDIT_COST;
  const isLoading = sttConfigLoading || betaStatusLoading;
  const isStartDisabled = insufficientCredits || isSttStartDisabled || isStarting || isLoading || !!sttConfigError;

  const handleStart = async () => {
    if (isStartDisabled) return;
    setIsStarting(true);
    setStartError(null);
    try {
      await Promise.resolve(onStart(buildStartPayload()));
      onClose();
    } catch (error) {
      setStartError(tm(startErrorKey(error)));
    } finally {
      setIsStarting(false);
    }
  };

  return (
    <Dialog open={isOpen} onOpenChange={(open) => !open && onClose()}>
      <DialogContent
        ref={setContainerRef}
        size="md"
        showCloseButton={false}
        className="max-h-[90dvh] overflow-y-auto"
        style={{ transform: `translate(calc(-50% + ${offset.x}px), calc(-50% + ${offset.y}px))` }}
      >
        {/* Header — #986 드래그 핸들 */}
        <DragHandle />
        <div
          {...handleProps}
          className="flex items-center justify-between border-b border-[var(--color-border)] px-6 py-4 cursor-grab active:cursor-grabbing"
        >
          <div className="flex items-center gap-2">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-red-100 dark:bg-red-950">
              <Mic className="h-4 w-4 text-red-600 dark:text-red-400" />
            </div>
            <DialogTitle className="text-base font-semibold text-[var(--color-text-primary)]">
              {tm('startDialog.title')}
            </DialogTitle>
            <SttStatusIndicator
              sttConnectionState={sttConnectionState}
              isSttConnecting={isSttConnecting}
              variant="modal"
            />
          </div>
          <DialogClose asChild>
            <Button variant="ghost" size="icon-sm" aria-label={tm('startDialog.close')}>
              <X className="h-4 w-4" />
            </Button>
          </DialogClose>
        </div>

        {/* Content */}
        <div className="space-y-5 p-6">
          {/* STT unsupported warning */}
          {!sttSupported && sttUnsupportedReason && (
            <div className="flex items-start gap-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2.5 dark:border-amber-800 dark:bg-amber-950/40">
              <AlertTriangle className="mt-0.5 h-4 w-4 flex-shrink-0 text-amber-600 dark:text-amber-400" />
              <p className="text-xs text-amber-700 dark:text-amber-300">
                {sttUnsupportedReason}
              </p>
            </div>
          )}

          {/* Title input */}
          <div className="space-y-1.5">
            <Label className="text-sm font-medium text-[var(--color-text-primary)]">
              {tm('startDialog.titleLabel')}
            </Label>
            <input
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder={getTodayTitle()}
              data-testid="meeting-title-input"
              className={cn(
                'w-full rounded-lg border border-[var(--color-border)] bg-[var(--color-background)]',
                'px-3 py-2 text-sm text-[var(--color-text-primary)]',
                'placeholder:text-[var(--color-text-tertiary)]',
                'outline-none focus:border-[var(--color-border-strong)]',
                'transition-colors'
              )}
            />
          </div>

          <div className="space-y-1.5">
            <Label htmlFor={speechLanguageId} className="text-sm font-medium text-[var(--color-text-primary)]">
              {tm('startDialog.languageLabel')}
            </Label>
            <select
              id={speechLanguageId}
              value={speechLanguage}
              onChange={(event) => selectSpeechLanguage(event.target.value)}
              className={cn(
                'w-full rounded-lg border border-[var(--color-border)] bg-[var(--color-background)]',
                'px-3 py-2 text-sm text-[var(--color-text-primary)]',
                'focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2',
                'focus-visible:outline-[var(--color-border-strong)] transition-colors',
              )}
            >
              {MEETING_SPEECH_LANGUAGES.map((language) => (
                <option key={language} value={language}>{tm(`startDialog.languageOptions.${language}`)}</option>
              ))}
            </select>
          </div>

          {/* Options */}
          <MeetingOptions
            transcriptEnabled={transcriptEnabled}
            onTranscriptChange={(enabled) => sttSupported && setTranscriptEnabled(enabled)}
            sttSupported={sttSupported}
            summaryEnabled={summaryEnabled}
            onSummaryChange={(enabled) => !summaryDisabled && setSummaryEnabled(enabled)}
            summaryDisabled={summaryDisabled}
            summaryDisabledReason={summaryDisabledReason}
            showSummaryCredit={showLegacyCredits}
          />

          {/* Credits notice */}
          {showLegacyCredits && (
            <div className="flex items-start gap-2 rounded-lg bg-[var(--color-hover)] px-3 py-2.5">
              <Info className="mt-0.5 h-4 w-4 flex-shrink-0 text-[var(--color-text-tertiary)]" />
              <p className="text-xs text-[var(--color-text-secondary)]">
                {summaryEnabled && !summaryDisabled
                  ? tm('startDialog.creditNotice', { credits: SUMMARY_CREDIT_COST })
                  : tm('startDialog.creditNoticeZero')}
              </p>
            </div>
          )}
          {startError && <p role="alert" className="text-sm text-error-500">{startError}</p>}
        </div>

        {/* Footer */}
        <div className="flex items-center justify-end gap-2 border-t border-[var(--color-border)] px-6 py-4">
          {/* STT config error */}
          {sttConfigError && (
            <p className="mr-auto text-xs text-error-500">
              {tm('startDialog.sttConfigError')}
            </p>
          )}
          {/* Credit insufficient warning */}
          {!sttConfigError && insufficientCredits && (
            <p className="mr-auto text-xs text-error-500">
              {t('meetingDialog.insufficientCredits', { required: SUMMARY_CREDIT_COST, balance: creditBalance ?? 0 })}
            </p>
          )}
          <Button variant="outline" onClick={onClose}>
            {t('dialog.cancel')}
          </Button>
          <Button
            variant="primary"
            onClick={handleStart}
            className="gap-1.5"
            disabled={isStartDisabled}
            data-testid="meeting-start-btn"
          >
            <Mic className="h-4 w-4" />
            {isLoading
              ? tm('startDialog.loading')
              : isStarting
                ? tm('startDialog.starting')
                : t('dialog.start')}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
});
