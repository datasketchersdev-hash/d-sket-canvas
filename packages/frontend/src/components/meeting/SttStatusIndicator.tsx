/**
 * SttStatusIndicator
 * 음성강화모드(STT) 연결 상태를 표시하는 재사용 인디케이터.
 * CanvasToolbar, MeetingStartDialog 등에서 사용.
 */

import { memo } from 'react';
import { useTranslation } from 'react-i18next';
import * as Tooltip from '@radix-ui/react-tooltip';

import { cn } from '@/lib/utils';
import type { MeetingSttConnectionState } from '@/hooks/useMeetingSession';

type IndicatorState = MeetingSttConnectionState | 'ready';

interface SttStatusIndicatorProps {
  sttConnectionState?: MeetingSttConnectionState;
  isSttConnecting?: boolean;
  /** true면 isMeetingActive=true일 때만 렌더 */
  showOnlyWhenActive?: boolean;
  isMeetingActive?: boolean;
  /** modal: 배경+테두리 포함, toolbar: 배경만 */
  variant?: 'toolbar' | 'modal';
  className?: string;
}

interface StateConfig {
  label: string;
  description: string;
  dotClass: string;
  textClass: string;
  pulse: boolean;
}

export const SttStatusIndicator = memo(function SttStatusIndicator({
  sttConnectionState,
  isSttConnecting = false,
  showOnlyWhenActive = false,
  isMeetingActive = false,
  variant = 'toolbar',
  className,
}: SttStatusIndicatorProps) {
  const { t } = useTranslation('meeting');

  if (showOnlyWhenActive && !isMeetingActive) return null;

  const effectiveState: IndicatorState = isSttConnecting
    ? 'connecting'
    : (sttConnectionState ?? 'ready');

  const stateMap: Record<IndicatorState, StateConfig> = {
    ready: {
      label: t('startDialog.voiceEnhancement.ready'),
      description: t('sttIndicator.tooltip.readyDesc'),
      dotClass: 'bg-slate-400',
      textClass: 'text-slate-600 dark:text-slate-400',
      pulse: false,
    },
    connecting: {
      label: t('sttIndicator.connecting'),
      description: t('sttIndicator.tooltip.connectingDesc'),
      dotClass: 'bg-yellow-500',
      textClass: 'text-yellow-600 dark:text-yellow-400',
      pulse: true,
    },
    connected: {
      label: t('sttIndicator.connected'),
      description: t('sttIndicator.tooltip.connectedDesc'),
      dotClass: 'bg-green-500',
      textClass: 'text-green-600 dark:text-green-400',
      pulse: false,
    },
    reconnecting: {
      label: t('sttIndicator.reconnecting'),
      description: t('sttIndicator.tooltip.reconnectingDesc'),
      dotClass: 'bg-yellow-500',
      textClass: 'text-yellow-600 dark:text-yellow-400',
      pulse: true,
    },
    disconnected: {
      label: t('sttIndicator.disconnected'),
      description: t('sttIndicator.tooltip.disconnectedDesc'),
      dotClass: 'bg-red-500',
      textClass: 'text-red-600 dark:text-red-400',
      pulse: true,
    },
  };

  const config = stateMap[effectiveState];

  const wrapperClass = cn(
    'flex items-center gap-1.5 rounded-md px-2 py-1',
    variant === 'toolbar' && 'bg-[var(--color-surface)]',
    variant === 'modal' && 'border border-[var(--color-border)] bg-[var(--color-surface)]',
    className,
  );

  return (
    <Tooltip.Provider delayDuration={200}>
      <Tooltip.Root>
        <Tooltip.Trigger asChild>
          <div
            role="status"
            aria-label={`${t('sttIndicator.label')} ${config.label}`}
            aria-live="polite"
            className={wrapperClass}
          >
            <span className="relative flex h-2 w-2">
              {config.pulse && (
                <span
                  className={cn(
                    'absolute inline-flex h-full w-full animate-ping rounded-full opacity-75',
                    config.dotClass,
                  )}
                />
              )}
              <span className={cn('relative inline-flex h-2 w-2 rounded-full', config.dotClass)} />
            </span>
            <span className={cn('text-xs font-medium whitespace-nowrap', config.textClass)}>
              <span className="hidden sm:inline">{t('sttIndicator.label')} </span>
              {config.label}
            </span>
          </div>
        </Tooltip.Trigger>
        <Tooltip.Portal>
          <Tooltip.Content
            className="z-50 max-w-xs rounded-lg border border-[var(--color-border)] bg-[var(--color-surface)] p-3 shadow-lg"
            sideOffset={8}
          >
            <div className="flex flex-col gap-1.5">
              <div className="flex items-center gap-2">
                <span className={cn('inline-flex h-2 w-2 rounded-full', config.dotClass)} />
                <span className="text-sm font-medium text-[var(--color-text-primary)]">
                  {t('sttIndicator.label')} {config.label}
                </span>
              </div>
              <p className="text-xs text-[var(--color-text-secondary)]">
                {config.description}
              </p>
            </div>
            <Tooltip.Arrow className="fill-[var(--color-surface)]" />
          </Tooltip.Content>
        </Tooltip.Portal>
      </Tooltip.Root>
    </Tooltip.Provider>
  );
});

export default SttStatusIndicator;
