/**
 * RelationSuggestionPanel — #1155-5 MVVM View
 *
 * View 전용: useRelationSuggestion ViewModel 훅에서 반환된 state/callbacks만 사용.
 * 비즈니스 로직(제외 토글, 파생 계산, 수락 처리) 없음.
 */

import { Loader2, Network, X, Sparkles, CheckCircle2, XCircle, ArrowRight, Check } from 'lucide-react';
import { useTranslation } from 'react-i18next';

import { Button } from '@d-sket/design-system';
import { cn } from '@/lib/utils';
import type {
  RelationExtractionResult,
  SuggestedNode,
  SuggestedEdge,
} from '@/lib/api/meeting';
import { useRelationSuggestion } from '@/hooks/useRelationSuggestion';

/* ------------------------------------------------------------------ */
/*  Types                                                              */
/* ------------------------------------------------------------------ */

interface RelationSuggestionPanelProps {
  result: RelationExtractionResult;
  isLoading?: boolean;
  onAccept: (nodes: SuggestedNode[], edges: SuggestedEdge[]) => void;
  onReject: () => void;
  onClose: () => void;
}

const ENTITY_TYPE_COLORS: Record<string, string> = {
  person: 'bg-blue-100 text-blue-700 dark:bg-blue-900/40 dark:text-blue-300',
  system: 'bg-purple-100 text-purple-700 dark:bg-purple-900/40 dark:text-purple-300',
  task: 'bg-green-100 text-green-700 dark:bg-green-900/40 dark:text-green-300',
  decision: 'bg-amber-100 text-amber-700 dark:bg-amber-900/40 dark:text-amber-300',
  feature: 'bg-cyan-100 text-cyan-700 dark:bg-cyan-900/40 dark:text-cyan-300',
  concept: 'bg-rose-100 text-rose-700 dark:bg-rose-900/40 dark:text-rose-300',
};

/* ------------------------------------------------------------------ */
/*  Component                                                          */
/* ------------------------------------------------------------------ */

export function RelationSuggestionPanel({
  result,
  isLoading,
  onAccept,
  onReject,
  onClose,
}: RelationSuggestionPanelProps) {
  const { t } = useTranslation('meeting');
  const vm = useRelationSuggestion({ result, onAccept, onReject, onClose });

  if (isLoading) {
    return (
      <div className="flex flex-col items-center justify-center gap-3 rounded-xl border border-[var(--color-border)] bg-[var(--glass-bg-popup)] p-8 backdrop-blur-xl shadow-xl">
        <Loader2 className="h-8 w-8 animate-spin text-primary-500" />
        <p className="text-sm font-medium text-[var(--color-text-secondary)]">
          {t('relations.extracting', 'Extracting relations from transcript...')}
        </p>
      </div>
    );
  }

  if (result.entities.length === 0) {
    return (
      <div className="flex flex-col items-center gap-3 rounded-xl border border-[var(--color-border)] bg-[var(--glass-bg-popup)] p-8 backdrop-blur-xl shadow-xl">
        <Network className="h-8 w-8 text-[var(--color-text-tertiary)]" />
        <p className="text-sm text-[var(--color-text-secondary)]">
          {t('relations.noResults', 'No entities or relations found in the transcript.')}
        </p>
        <Button variant="ghost" size="sm" onClick={onClose}>
          {t('common.close', 'Close')}
        </Button>
      </div>
    );
  }

  return (
    <div className="flex max-h-[70dvh] w-full max-w-lg flex-col overflow-hidden rounded-xl border border-[var(--color-border)] bg-[var(--glass-bg-popup)] backdrop-blur-xl shadow-xl">
      {/* Header */}
      <div className="flex items-center justify-between border-b border-[var(--color-border)] px-4 py-3">
        <div className="flex items-center gap-2">
          <Sparkles className="h-4 w-4 text-primary-500" />
          <span className="text-sm font-semibold text-[var(--color-text-primary)]">
            {t('relations.title', 'AI Structure Suggestion')}
          </span>
        </div>
        <Button variant="ghost" size="icon" onClick={onClose}>
          <X className="h-4 w-4" />
        </Button>
      </div>

      {/* Summary bar */}
      <div className="flex items-center justify-between border-b border-[var(--color-border)] bg-[var(--color-background)] px-4 py-2">
        <span className="text-xs text-[var(--color-text-tertiary)]">
          {vm.acceptedEntities.length}/{result.entities.length} entities,{' '}
          {vm.acceptedRelations.length}/{result.relations.length} relations selected
        </span>
        <div className="flex gap-1">
          <button
            type="button"
            className="rounded px-2 py-0.5 text-xs font-medium text-[var(--color-text-primary)] hover:bg-[var(--color-surface-hover)]"
            onClick={vm.handleSelectAll}
          >
            Select All
          </button>
          <button
            className="rounded px-2 py-0.5 text-xs font-medium text-[var(--color-text-tertiary)] hover:bg-surface-hover"
            onClick={vm.handleDeselectAll}
          >
            Deselect All
          </button>
        </div>
      </div>

      {/* Scrollable content */}
      <div className="flex-1 overflow-y-auto px-4 py-3 space-y-4">
        {/* Entities */}
        <div>
          <h3 className="mb-2 text-xs font-semibold uppercase tracking-wider text-[var(--color-text-tertiary)]">
            Entities ({vm.acceptedEntities.length})
          </h3>
          <div className="space-y-1">
            {result.entities.map((entity) => {
              const isExcluded = vm.excludedEntityIds.has(entity.id);
              return (
                <div
                  key={entity.id}
                  className={cn(
                    'flex items-center gap-2 rounded-lg px-3 py-2 text-sm cursor-pointer transition-colors',
                    isExcluded
                      ? 'opacity-40 bg-[var(--color-background)]'
                      : 'bg-surface-hover/50 hover:bg-surface-hover',
                  )}
                  onClick={() => vm.toggleEntity(entity.id)}
                >
                  {isExcluded ? (
                    <XCircle className="h-4 w-4 shrink-0 text-[var(--color-text-tertiary)]" />
                  ) : (
                    <CheckCircle2 className="h-4 w-4 shrink-0 text-success-500" />
                  )}
                  <span className={cn('shrink-0 rounded px-1.5 py-0.5 text-[10px] font-medium', ENTITY_TYPE_COLORS[entity.type] ?? 'bg-gray-100 text-gray-700')}>
                    {entity.type}
                  </span>
                  <span className="flex-1 min-w-0 truncate font-medium text-[var(--color-text-primary)]">
                    {entity.label}
                  </span>
                  {entity.description && (
                    <span className="hidden sm:block max-w-[140px] truncate text-xs text-[var(--color-text-tertiary)]">
                      {entity.description}
                    </span>
                  )}
                </div>
              );
            })}
          </div>
        </div>

        {/* Relations */}
        {result.relations.length > 0 && (
          <div>
            <h3 className="mb-2 text-xs font-semibold uppercase tracking-wider text-[var(--color-text-tertiary)]">
              Relations ({vm.acceptedRelations.length})
            </h3>
            <div className="space-y-1">
              {result.relations.map((rel) => {
                const sourceEntity = result.entities.find((e) => e.id === rel.source);
                const targetEntity = result.entities.find((e) => e.id === rel.target);
                const isExcluded =
                  vm.excludedRelationIds.has(rel.id) ||
                  vm.excludedEntityIds.has(rel.source) ||
                  vm.excludedEntityIds.has(rel.target);

                return (
                  <div
                    key={rel.id}
                    className={cn(
                      'flex items-center gap-2 rounded-lg px-3 py-2 text-sm cursor-pointer transition-colors',
                      isExcluded
                        ? 'opacity-40 bg-[var(--color-background)]'
                        : 'bg-surface-hover/50 hover:bg-surface-hover',
                    )}
                    onClick={() => vm.toggleRelation(rel.id)}
                  >
                    {isExcluded ? (
                      <XCircle className="h-4 w-4 shrink-0 text-[var(--color-text-tertiary)]" />
                    ) : (
                      <CheckCircle2 className="h-4 w-4 shrink-0 text-success-500" />
                    )}
                    <span className="shrink-0 max-w-[100px] truncate text-[var(--color-text-primary)]">
                      {sourceEntity?.label ?? rel.source}
                    </span>
                    <ArrowRight className="h-3 w-3 shrink-0 text-[var(--color-text-tertiary)]" />
                    <span className="shrink-0 rounded bg-[var(--color-background)] px-1.5 py-0.5 text-[10px] font-medium text-[var(--color-text-secondary)]">
                      {rel.label}
                    </span>
                    <ArrowRight className="h-3 w-3 shrink-0 text-[var(--color-text-tertiary)]" />
                    <span className="flex-1 min-w-0 truncate text-[var(--color-text-primary)]">
                      {targetEntity?.label ?? rel.target}
                    </span>
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </div>

      {/* Footer */}
      <div className="flex items-center justify-end gap-2 border-t border-[var(--color-border)] px-4 py-3">
        <Button variant="ghost" size="sm" onClick={onReject}>
          <XCircle className="mr-1.5 h-4 w-4" />
          {t('relations.reject', 'Reject')}
        </Button>
        <Button
          variant="primary"
          size="sm"
          onClick={vm.handleAccept}
          disabled={vm.acceptedEntities.length === 0}
        >
          <Check className="mr-1.5 h-4 w-4" />
          {t('relations.accept', 'Accept')} ({vm.acceptedEntities.length} nodes, {vm.acceptedRelations.length} edges)
        </Button>
      </div>
    </div>
  );
}
