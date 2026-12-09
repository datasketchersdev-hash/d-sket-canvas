/**
 * Connection Status Component (#1201 dedup)
 * 헤더용 컴팩트 도트 인디케이터 — 연결됨=초록, 끊김/재시도/연결중=빨강+pulse
 * 상세는 hover/tap tooltip 으로 노출 (재시도 횟수, 에러 메시지, 보류 작업)
 */

import { memo } from 'react';
import { useTranslation } from 'react-i18next';
import * as Tooltip from '@radix-ui/react-tooltip';
import { AlertTriangle } from 'lucide-react';

import { useCollaborationVM } from '@/hooks/mvvm/useCollaborationVM';
import { cn } from '@/lib/utils';
import type { ConnectionState } from '@/types/collaboration';

export interface ConnectionStatusProps {
  showLabel?: boolean;
  className?: string;
}

interface StateConfig {
  label: string;
  description: string;
  isHealthy: boolean;
}

export const ConnectionStatus = memo(function ConnectionStatus({
  showLabel = false,
  className,
}: ConnectionStatusProps) {
  const { t } = useTranslation('canvas');
  const { connectionState, connectionError, reconnectAttempts, pendingOperations } = useCollaborationVM();

  const stateConfig: Record<ConnectionState, StateConfig> = {
    connected: {
      label: t('connection.connected.label'),
      description: t('connection.connected.description'),
      isHealthy: true,
    },
    connecting: {
      label: t('connection.connecting.label'),
      description: t('connection.connecting.description'),
      isHealthy: false,
    },
    reconnecting: {
      label: t('connection.reconnecting.label'),
      description: t('connection.reconnecting.description'),
      isHealthy: false,
    },
    disconnected: {
      label: t('connection.disconnected.label'),
      description: t('connection.disconnected.description'),
      isHealthy: false,
    },
  };

  const config = stateConfig[connectionState];
  const dotColor = config.isHealthy ? 'bg-green-500' : 'bg-red-500';
  const labelColor = config.isHealthy ? 'text-green-600 dark:text-green-400' : 'text-red-600 dark:text-red-400';
  const hasError = connectionState === 'disconnected' && connectionError;
  const hasPendingOps = pendingOperations.length > 0;

  return (
    <Tooltip.Provider delayDuration={200}>
      <Tooltip.Root>
        <Tooltip.Trigger asChild>
          <button
            type="button"
            aria-label={config.label}
            className={cn(
              'flex items-center gap-1.5 rounded-md px-1.5 py-1 transition-colors',
              'hover:bg-[var(--color-background)] focus:outline-none focus-visible:ring-2 focus-visible:ring-primary-400',
              className
            )}
          >
            <span className="relative flex h-2 w-2">
              {!config.isHealthy && (
                <span
                  className={cn(
                    'absolute inline-flex h-full w-full animate-ping rounded-full opacity-75',
                    dotColor
                  )}
                />
              )}
              <span className={cn('relative inline-flex h-2 w-2 rounded-full', dotColor)} />
            </span>

            {showLabel && (
              <span className={cn('text-xs font-medium', labelColor)}>{config.label}</span>
            )}
          </button>
        </Tooltip.Trigger>
        <Tooltip.Portal>
          <Tooltip.Content
            className="z-50 max-w-xs rounded-lg border border-[var(--color-border)] bg-[var(--color-surface)] p-3 shadow-lg"
            sideOffset={8}
          >
            <div className="flex flex-col gap-2">
              <div className="flex items-center gap-2">
                <span className={cn('inline-flex h-2 w-2 rounded-full', dotColor)} />
                <span className="font-medium text-[var(--color-text-primary)]">
                  {config.label}
                </span>
              </div>

              <p className="text-sm text-[var(--color-text-secondary)]">
                {config.description}
              </p>

              {hasError && (
                <div className="flex items-start gap-2 rounded-md bg-red-50 p-2 dark:bg-red-950">
                  <AlertTriangle className="h-4 w-4 shrink-0 text-red-500" />
                  <p className="text-xs text-red-700 dark:text-red-300">{connectionError}</p>
                </div>
              )}

              {connectionState === 'reconnecting' && reconnectAttempts > 0 && (
                <p className="text-xs text-[var(--color-text-tertiary)]">
                  {t('connection.reconnectAttempt', { current: reconnectAttempts, max: 10 })}
                </p>
              )}

              {hasPendingOps && (
                <div className="flex items-start gap-2 rounded-md bg-yellow-50 p-2 dark:bg-yellow-950">
                  <AlertTriangle className="h-4 w-4 shrink-0 text-yellow-500" />
                  <p className="text-xs text-yellow-700 dark:text-yellow-300">
                    {t('connection.pendingSync', { count: pendingOperations.length })}
                  </p>
                </div>
              )}
            </div>
            <Tooltip.Arrow className="fill-[var(--color-surface)]" />
          </Tooltip.Content>
        </Tooltip.Portal>
      </Tooltip.Root>
    </Tooltip.Provider>
  );
});

export default ConnectionStatus;
