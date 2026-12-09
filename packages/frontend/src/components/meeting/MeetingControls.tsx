/**
 * MeetingControls
 * Owns one set of meeting controls across the desktop and mobile layouts.
 *
 * MVVM: 모든 상태/핸들러는 useMeetingControlsVM이 흡수. 이 컴포넌트는 순수 View.
 */

import * as React from 'react';
import { createPortal } from 'react-dom';
import { Panel } from '@xyflow/react';
import * as AlertDialog from '@radix-ui/react-alert-dialog';
import { Pause, Play, Square, Mic, Coins, Radio, Loader2 } from 'lucide-react';
import { useTranslation } from 'react-i18next';

import { type UseMeetingControlsVMResult, useMeetingControlsVM } from '@/hooks/mvvm/useMeetingControlsVM';
import { cn, formatSecondsToMMSS } from '@/lib/utils';
import { Button } from '@d-sket/design-system';
import { MobileMeetingPanel } from './MeetingPanel';

// #820: Use shared formatSecondsToMMSS
const formatTime = formatSecondsToMMSS;

interface MeetingControlsProps {
  isMobile: boolean;
  canvasRef: React.RefObject<HTMLDivElement>;
  showDesktopControls: boolean;
  isAgendaVisible?: boolean;
  showAudioIssue: boolean;
  sessionId?: string;
  onPause?: () => void;
  onResume?: () => void;
  onEnd?: () => void | Promise<void>;
}

export const MeetingControls = React.memo(function MeetingControls({
  isMobile,
  canvasRef,
  showDesktopControls,
  isAgendaVisible,
  showAudioIssue,
  sessionId,
  onPause,
  onResume,
  onEnd,
}: MeetingControlsProps) {
  const { t } = useTranslation('meeting');
  const vm = useMeetingControlsVM({ sessionId, onPause, onResume, onEnd });
  const [desktopContainer, setDesktopContainer] = React.useState<HTMLDivElement | null>(null);
  React.useLayoutEffect(() => {
    if (!isMobile) setDesktopContainer(canvasRef.current);
  }, [canvasRef, isMobile]);

  const actions = vm.isActive || vm.isPaused ? <MeetingControlActions vm={vm} /> : null;
  if (isMobile) {
    const statusMessage = vm.isEnding ? t('panel.saving') : showAudioIssue ? vm.audioStatusText : '';
    return createPortal(
      <MobileMeetingPanel actions={actions} audioStatusText={statusMessage} creditsUsed={vm.creditsUsed} />,
      document.body,
    );
  }
  if (!showDesktopControls || !desktopContainer) return null;

  return createPortal(
    <Panel position={isAgendaVisible ? 'top-right' : 'top-center'}
      className={isAgendaVisible ? '!top-0 !z-30' : '!top-20'}>
      <div
        className={cn(
          'flex w-full max-w-[480px] flex-col gap-2 rounded-2xl border border-[var(--glass-border)]',
          'bg-[var(--glass-bg-bar)] px-3 py-3 shadow-xl backdrop-blur-xl sm:px-4'
        )}
      >
        {/* Top row: title + recording indicator + timer + controls */}
        <div className="flex items-center gap-3">
          {/* Recording indicator */}
          <div className="flex flex-shrink-0 items-center gap-1.5">
            <div
              className={cn(
                'h-2.5 w-2.5 rounded-full bg-red-500 transition-opacity duration-300',
                vm.isActive ? (vm.dotVisible ? 'opacity-100' : 'opacity-20') : 'opacity-40'
              )}
            />
            <Mic className="h-3.5 w-3.5 text-[var(--color-text-tertiary)]" />
          </div>

          {/* Title */}
          <span
            className="max-w-[120px] flex-1 truncate text-sm font-medium text-[var(--color-text-primary)] sm:max-w-[200px]"
            title={vm.title}
          >
            {vm.title}
          </span>

          {/* Timer */}
          <span className="flex-shrink-0 font-mono text-sm font-semibold tabular-nums text-[var(--color-text-primary)]">
            {formatTime(vm.elapsedSeconds)}
          </span>

          {actions}
        </div>

        {/* Bottom row: interim text preview + credits */}
        <div className="flex items-center gap-2">
          {/* #1022: Animated STT activity indicator */}
          {vm.isActive && !vm.isPaused && (
            <div className="flex shrink-0 items-end gap-[2px]" aria-hidden="true">
              {[0, 1, 2].map((i) => (
                <span
                  key={i}
                  className={cn(
                    'w-[3px] rounded-full bg-primary-500 transition-all',
                    vm.interimText ? 'animate-bounce' : 'h-[4px] opacity-40'
                  )}
                  style={
                    vm.interimText
                      ? {
                          height: `${8 + i * 4}px`,
                          animationDelay: `${i * 0.1}s`,
                          animationDuration: '0.6s',
                        }
                      : undefined
                  }
                />
              ))}
            </div>
          )}

          {/* Interim text */}
          <div
            aria-live="polite"
            aria-atomic="true"
            className={cn(
              'min-h-[1.4rem] flex-1 overflow-hidden rounded-md px-2 py-1',
              'bg-[var(--color-background)] text-xs text-[var(--color-text-secondary)]',
              'border transition-colors duration-200',
              vm.interimText || vm.latestTranscriptText
                ? 'border-primary-400/60 bg-primary-50/30 dark:bg-primary-950/20'
                : 'border-[var(--color-border)]',
              vm.isPaused && 'opacity-50'
            )}
          >
            <span
              className={cn(
                'line-clamp-2',
                (vm.interimText || vm.latestTranscriptText) && 'italic text-[var(--color-text-primary)]'
              )}
            >
              {vm.isPaused
                ? t('controls.paused')
                : vm.interimText || vm.latestTranscriptText || vm.audioStatusText || (vm.isActive ? t('controls.listening') : '')}
            </span>
          </div>

          {/* Credits used */}
          {vm.creditsUsed > 0 && (
            <div className="flex flex-shrink-0 items-center gap-1 text-xs text-[var(--color-text-tertiary)]">
              <Coins className="h-3 w-3" />
              <span>{vm.creditsUsed}</span>
            </div>
          )}
        </div>
      </div>
    </Panel>,
    desktopContainer,
  );
});


function MeetingControlActions({ vm }: { vm: UseMeetingControlsVMResult }) {
  const { t } = useTranslation('meeting');
  const pauseLabel = t(vm.isActive ? 'controls.pause' : 'controls.resume');
  const recordingLabel = t(vm.isRecording ? 'controls.stopRecording' : vm.isUploading ? 'controls.uploading' : 'controls.startRecording');

  return (
    <>
      {/* Recording button */}
      <Button
        variant="ghost"
        size="icon-sm"
        onClick={vm.toggleRecording}
        title={recordingLabel}
        aria-label={recordingLabel}
        disabled={vm.isUploading || vm.isEnding}
        className={cn(
          'flex-shrink-0 min-w-[44px] min-h-[44px]',
          vm.isRecording && 'text-red-500 hover:bg-red-50 hover:text-red-600 dark:hover:bg-red-950'
        )}
      >
        {vm.isUploading ? (
          <Loader2 className="h-5 w-5 animate-spin" />
        ) : (
          <Radio className={cn('h-5 w-5', vm.isRecording && 'fill-current')} />
        )}
      </Button>

      {/* Pause / Resume — #103: min 44px touch target */}
      <Button
        variant="ghost"
        size="icon-sm"
        onClick={vm.isActive ? vm.handlePause : vm.handleResume}
        title={pauseLabel}
        aria-label={pauseLabel}
        disabled={vm.isEnding}
        className="flex-shrink-0 min-w-[44px] min-h-[44px]"
        data-testid={vm.isActive ? 'meeting-pause-btn' : 'meeting-resume-btn'}
      >
        {vm.isActive ? <Pause className="h-5 w-5" /> : <Play className="h-5 w-5" />}
      </Button>

      {/* End meeting — with confirmation */}
      <AlertDialog.Root>
        <AlertDialog.Trigger asChild>
          <Button
            variant="ghost"
            size="icon-sm"
            title={t('controls.end')}
            aria-label={t('controls.end')}
            disabled={vm.isEnding}
            className="flex-shrink-0 min-w-[44px] min-h-[44px] text-red-500 hover:bg-red-50 hover:text-red-600 dark:hover:bg-red-950"
            data-testid="meeting-end-btn"
          >
            <Square className="h-5 w-5 fill-current" />
          </Button>
        </AlertDialog.Trigger>
        <AlertDialog.Portal>
          <AlertDialog.Overlay className="fixed inset-0 z-50 data-[state=open]:animate-in data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=open]:fade-in-0" />
          <AlertDialog.Content className="fixed left-1/2 top-1/2 z-50 w-full max-w-sm -translate-x-1/2 -translate-y-1/2 rounded-2xl border border-[var(--glass-border)] bg-[var(--glass-bg-popup)] backdrop-blur-xl p-6 shadow-xl data-[state=open]:animate-in data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=open]:fade-in-0 data-[state=closed]:zoom-out-95 data-[state=open]:zoom-in-95">
            <AlertDialog.Title className="mb-2 text-base font-semibold text-[var(--color-text-primary)]">
              {t('controls.endConfirmTitle')}
            </AlertDialog.Title>
            <AlertDialog.Description className="mb-5 text-sm text-[var(--color-text-secondary)]">
              {t('controls.endConfirmDesc')}
              {vm.creditsUsed > 0 && (
                <span className="mt-1 block text-xs text-[var(--color-text-tertiary)]">
                  {t('controls.creditsUsed', { count: vm.creditsUsed })}
                </span>
              )}
            </AlertDialog.Description>
            <div className="flex justify-end gap-2">
              <AlertDialog.Cancel asChild>
                <Button variant="outline" size="sm">
                  {t('controls.cancel')}
                </Button>
              </AlertDialog.Cancel>
              <AlertDialog.Action asChild>
                <Button
                  variant="primary"
                  size="sm"
                  onClick={vm.handleEnd}
                  className="bg-red-500 hover:bg-red-600"
                >
                  {t('controls.confirm')}
                </Button>
              </AlertDialog.Action>
            </div>
          </AlertDialog.Content>
        </AlertDialog.Portal>
      </AlertDialog.Root>
    </>
  );
}
