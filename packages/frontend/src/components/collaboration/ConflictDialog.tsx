/**
 * Conflict Dialog Component
 * Handles edit conflicts during real-time collaboration
 */

import { memo, useState, useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { Dialog, DialogContent, DialogTitle, DialogDescription, DialogClose } from '@d-sket/design-system';
import { AlertTriangle, User, Clock, Check, X, GitMerge, Zap } from 'lucide-react';

import { useCollaborationVM } from '@/hooks/mvvm/useCollaborationVM';
import { Button } from '@d-sket/design-system';
import { cn, getI18nLocale } from '@/lib/utils';
import { tryAutoMerge } from '@/lib/conflict-resolver';
import type { Conflict, Operation } from '@/types/collaboration';
import { loggers } from '@/lib/logger';

export interface ConflictDialogProps {
  conflict: Conflict;
  onResolve: (resolution: 'mine' | 'theirs' | 'merge', resolvedOperation: Operation) => void;
  onDismiss?: () => void;
}

/**
 * Format operation data for display.
 * Position labels are English (technical data, locale-independent).
 */
function formatOperationData(operation: Operation): string {
  const data = operation.data as Record<string, unknown>;

  if (operation.type === 'node:update' || operation.type === 'node:create') {
    if (typeof data === 'object' && data !== null) {
      if ('text' in data) return String(data.text);
      if ('label' in data) return String(data.label);
      if ('position' in data) {
        const pos = data.position as { x: number; y: number };
        return `Position: (${Math.round(pos.x)}, ${Math.round(pos.y)})`;
      }
    }
  }

  if (operation.type === 'node:move') {
    const pos = data as { x?: number; y?: number };
    if (typeof pos?.x === 'number' && typeof pos?.y === 'number') {
      return `Position: (${Math.round(pos.x)}, ${Math.round(pos.y)})`;
    }
  }

  return JSON.stringify(data, null, 2);
}

/**
 * Format timestamp — I18N-BUG-001: use i18n locale instead of hardcoded 'ko-KR'
 */
function formatTimestamp(timestamp: number): string {
  const date = new Date(timestamp);
  return date.toLocaleTimeString(getI18nLocale(), {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  });
}

/**
 * Conflict dialog for resolving edit conflicts
 */
export const ConflictDialog = memo(function ConflictDialog({
  conflict,
  onResolve,
  onDismiss,
}: ConflictDialogProps) {
  const { t } = useTranslation('editor');
  const [selectedResolution, setSelectedResolution] = useState<
    'mine' | 'theirs' | 'merge' | null
  >(null);

  const localData = useMemo(
    () => formatOperationData(conflict.localOperation),
    [conflict.localOperation],
  );
  const remoteData = useMemo(
    () => formatOperationData(conflict.remoteOperation),
    [conflict.remoteOperation],
  );

  // Attempt a merge preview so the user can see what the merged result looks like
  const mergeResult = useMemo(
    () => tryAutoMerge(conflict),
    [conflict],
  );
  const mergePreview = useMemo(() => {
    if (!mergeResult.merged) return null;
    return formatOperationData(mergeResult.operation);
  }, [mergeResult]);

  const canMerge = conflict.type === 'content' && mergeResult.merged;

  const handleResolve = () => {
    if (!selectedResolution) return;

    let resolvedOperation: Operation;
    if (selectedResolution === 'mine') {
      resolvedOperation = conflict.localOperation;
    } else if (selectedResolution === 'theirs') {
      resolvedOperation = conflict.remoteOperation;
    } else {
      // merge — use the auto-merged op if available, fallback to local
      resolvedOperation =
        mergeResult.merged ? mergeResult.operation : conflict.localOperation;
    }

    onResolve(selectedResolution, resolvedOperation);
  };

  // I18N-BUG-003/004: conflict labels via i18n
  const conflictLabel =
    t(`conflict.types.${conflict.type}`, t('conflict.types.edit'));
  const conflictDesc =
    conflict.description ??
    t(`conflict.descriptions.${conflict.type}`, t('conflict.descriptions.default'));

  return (
    <Dialog open={true} onOpenChange={(open) => !open && onDismiss?.()}>
      <DialogContent
        size="md"
        showCloseButton={false}
        className="max-w-2xl max-h-[90dvh] overflow-y-auto p-6"
      >
          {/* Header */}
          <div className="flex items-start gap-4 mb-6">
            <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-yellow-100 dark:bg-yellow-900">
              <AlertTriangle className="h-6 w-6 text-yellow-600 dark:text-yellow-400" />
            </div>
            <div className="flex-1">
              <DialogTitle className="text-lg font-semibold text-[var(--color-text-primary)]">
                {conflictLabel}
              </DialogTitle>
              <DialogDescription className="mt-1 text-sm text-[var(--color-text-secondary)]">
                {conflictDesc}
              </DialogDescription>
            </div>
            <DialogClose asChild>
              <button
                className="rounded-lg p-2 hover:bg-[var(--color-background)] transition-colors"
                aria-label={t('conflict.close')}
              >
                <X className="h-5 w-5 text-[var(--color-text-tertiary)]" />
              </button>
            </DialogClose>
          </div>

          {/* Comparison */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 mb-4 max-h-[40dvh] sm:max-h-none overflow-y-auto sm:overflow-visible">
            {/* My changes */}
            <button
              type="button"
              aria-pressed={selectedResolution === 'mine'}
              className={cn(
                'rounded-xl border-2 p-4 text-left transition-colors',
                selectedResolution === 'mine'
                  ? 'border-[var(--color-button-selected-border)] bg-[var(--color-button-selected)]'
                  : 'border-[var(--color-border)] hover:border-[var(--color-button-selected-border)]',
              )}
              onClick={() => setSelectedResolution('mine')}
            >
              <div className="flex items-center gap-2 mb-3">
                <User className="h-4 w-4 text-primary-500" />
                <span className="text-sm font-medium text-[var(--color-text-primary)]">
                  {t('conflict.keepMine')}
                </span>
                {selectedResolution === 'mine' && (
                  <Check className="ml-auto size-4 text-[color:var(--color-button-selected-foreground)]" />
                )}
              </div>
              <div className="rounded-lg bg-[var(--color-background)] p-3 mb-3">
                <pre className="text-xs text-[var(--color-text-secondary)] whitespace-pre-wrap break-words">
                  {localData}
                </pre>
              </div>
              <div className="flex items-center gap-2 text-xs text-[var(--color-text-tertiary)]">
                <Clock className="h-3 w-3" />
                {formatTimestamp(conflict.localOperation.timestamp)}
              </div>
            </button>

            {/* Server version */}
            <button
              type="button"
              aria-pressed={selectedResolution === 'theirs'}
              className={cn(
                'rounded-xl border-2 p-4 text-left transition-colors',
                selectedResolution === 'theirs'
                  ? 'border-[var(--color-button-selected-border)] bg-[var(--color-button-selected)]'
                  : 'border-[var(--color-border)] hover:border-[var(--color-button-selected-border)]',
              )}
              onClick={() => setSelectedResolution('theirs')}
            >
              <div className="flex items-center gap-2 mb-3">
                <User className="h-4 w-4 text-violet-500" />
                <span className="text-sm font-medium text-[var(--color-text-primary)]">
                  {t('conflict.useServer')}
                </span>
                {selectedResolution === 'theirs' && (
                  <Check className="ml-auto size-4 text-[color:var(--color-button-selected-foreground)]" />
                )}
              </div>
              <div className="rounded-lg bg-[var(--color-background)] p-3 mb-3">
                <pre className="text-xs text-[var(--color-text-secondary)] whitespace-pre-wrap break-words">
                  {remoteData}
                </pre>
              </div>
              <div className="flex items-center gap-2 text-xs text-[var(--color-text-tertiary)]">
                <Clock className="h-3 w-3" />
                {formatTimestamp(conflict.remoteOperation.timestamp)}
              </div>
            </button>
          </div>

          {/* Merge option — only for content conflicts where merge is feasible */}
          {canMerge && (
            <button
              type="button"
              className={cn(
                'w-full rounded-xl border-2 p-4 mb-6 text-left transition-colors',
                selectedResolution === 'merge'
                  ? 'border-green-500 bg-green-50 dark:bg-green-950'
                  : 'border-[var(--color-border)] hover:border-green-300',
              )}
              onClick={() => setSelectedResolution('merge')}
            >
              <div className="flex items-center gap-2 mb-2">
                <GitMerge className="h-4 w-4 text-green-500" />
                <span className="text-sm font-medium text-[var(--color-text-primary)]">
                  {t('conflict.tryMerge')}
                </span>
                <span className="ml-2 rounded-full bg-green-100 dark:bg-green-900 px-2 py-0.5 text-xs text-green-700 dark:text-green-300 font-medium">
                  {t('conflict.recommended')}
                </span>
                {selectedResolution === 'merge' && (
                  <Check className="ml-auto h-4 w-4 text-green-500" />
                )}
              </div>
              <p className="text-xs text-[var(--color-text-secondary)] mb-3">
                {t('conflict.mergeHint')}
              </p>
              {mergePreview && (
                <div className="rounded-lg bg-[var(--color-background)] p-3">
                  <div className="flex items-center gap-1 mb-1.5 text-xs text-green-600 dark:text-green-400 font-medium">
                    <Zap className="h-3 w-3" />
                    {t('conflict.mergePreview')}
                  </div>
                  <pre className="text-xs text-[var(--color-text-secondary)] whitespace-pre-wrap break-words">
                    {mergePreview}
                  </pre>
                </div>
              )}
            </button>
          )}

          {/* Spacer when merge option is hidden */}
          {!canMerge && <div className="mb-6" />}

          {/* Actions */}
          <div className="flex items-center justify-end gap-3">
            <Button variant="ghost" onClick={onDismiss}>
              {t('conflict.cancel')}
            </Button>
            <Button
              variant="primary"
              onClick={handleResolve}
              disabled={!selectedResolution}
            >
              {t('conflict.apply')}
            </Button>
          </div>
      </DialogContent>
    </Dialog>
  );
});

/**
 * Conflict dialog container that uses collaboration store
 */
export const ConflictDialogContainer = memo(function ConflictDialogContainer() {
  const { pendingConflict, resolveConflictWith, resolveConflict } = useCollaborationVM();

  if (!pendingConflict) {
    return null;
  }

  const handleResolve = (
    resolution: 'mine' | 'theirs' | 'merge',
    resolvedOperation: Operation,
  ) => {
    loggers.canvas.debug('[ConflictDialog] Resolving conflict with:', resolution);
    // resolveConflictWith: applies the chosen operation and re-emits to the
    // server via the handler registered by useWebSocket.
    resolveConflictWith(resolvedOperation, resolution);
  };

  return (
    <ConflictDialog
      conflict={pendingConflict}
      onResolve={handleResolve}
      onDismiss={resolveConflict}
    />
  );
});

export default ConflictDialog;
