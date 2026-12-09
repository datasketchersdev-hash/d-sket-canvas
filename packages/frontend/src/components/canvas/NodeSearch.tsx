/**
 * NodeSearch (#88) — Canvas node search overlay
 *
 * Ctrl+F / Cmd+F → search bar at top center
 * Real-time client-side text+label search
 * Match highlight, prev/next navigation, fitView on click
 * ESC to close, match counter (3/15)
 *
 * #1209: 비즈니스 로직은 useNodeSearch ViewModel 훅으로 추출.
 * 이 컴포넌트는 vm 결과만 소비하는 View.
 */

import { memo } from 'react';
import { Search, X, ChevronUp, ChevronDown, Replace, ReplaceAll } from 'lucide-react';
import { useTranslation } from 'react-i18next';

import { useNodeSearch } from '@/hooks/useNodeSearch';
import { cn } from '@/lib/utils';

interface NodeSearchProps {
  isOpen: boolean;
  onClose: () => void;
}

export const NodeSearch = memo(function NodeSearch({ isOpen, onClose }: NodeSearchProps) {
  const { t } = useTranslation('canvas');
  const vm = useNodeSearch({ isOpen, onClose });

  if (!isOpen) return null;

  return (
    <div className="fixed top-16 left-1/2 z-50 -translate-x-1/2" role="search" aria-label={t('nodeSearch.ariaLabel')}>
      <div className={cn(
        'relative flex items-center gap-2 rounded-xl border border-[var(--glass-border)] bg-[var(--glass-bg-bar)] backdrop-blur-xl px-3 py-2 shadow-xl',
        'min-w-[320px] sm:min-w-[400px]',
      )}>
        <Search className="h-4 w-4 shrink-0 text-[var(--color-text-tertiary)]" />

        <input
          ref={vm.inputRef}
          type="text"
          value={vm.query}
          onChange={(e) => vm.setQuery(e.target.value)}
          onKeyDown={vm.handleKeyDown}
          placeholder={t('nodeSearch.placeholder')}
          className="flex-1 bg-transparent text-sm text-[var(--color-text-primary)] placeholder:text-[var(--color-text-tertiary)] outline-none"
          aria-label={t('nodeSearch.inputAriaLabel')}
        />

        {/* Match counter */}
        {vm.query.trim() && (
          <span className="shrink-0 rounded bg-[var(--color-surface-raised,var(--color-border))] px-2 py-0.5 text-xs font-medium text-[var(--color-text-secondary)] tabular-nums">
            {vm.matches.length > 0 ? `${vm.currentIndex + 1}/${vm.matches.length}` : t('nodeSearch.noResults')}
          </span>
        )}

        {/* No-results hint — shown below the search bar when query has no matches */}
        {vm.query.trim() && vm.matches.length === 0 && (
          <div className="absolute top-full left-0 right-0 mt-1 rounded-lg border border-[var(--glass-border)] bg-[var(--glass-bg-bar)] backdrop-blur-xl px-3 py-2 text-xs text-[var(--color-text-secondary)] shadow-md">
            {t('nodeSearch.noResultsHint')}
          </div>
        )}

        {/* Navigation */}
        <div className="flex shrink-0 items-center gap-0.5">
          <button
            onClick={vm.goPrev}
            disabled={vm.matches.length === 0}
            className="rounded p-1 min-h-[44px] min-w-[44px] flex items-center justify-center text-[var(--color-text-tertiary)] hover:bg-[var(--color-hover)] disabled:opacity-30"
            aria-label={t('nodeSearch.prevResult')}
          >
            <ChevronUp className="h-4 w-4" />
          </button>
          <button
            onClick={vm.goNext}
            disabled={vm.matches.length === 0}
            className="rounded p-1 min-h-[44px] min-w-[44px] flex items-center justify-center text-[var(--color-text-tertiary)] hover:bg-[var(--color-hover)] disabled:opacity-30"
            aria-label={t('nodeSearch.nextResult')}
          >
            <ChevronDown className="h-4 w-4" />
          </button>
        </div>

        {/* Replace toggle */}
        <button
          onClick={vm.toggleShowReplace}
          className={cn(
            'rounded p-1 min-h-[44px] min-w-[44px] flex items-center justify-center hover:bg-[var(--color-surface-hover)]',
            vm.showReplace
              ? 'bg-[var(--color-button-selected)] text-[color:var(--color-button-selected-foreground)]'
              : 'text-[var(--color-text-tertiary)]',
          )}
          aria-label="Toggle replace"
          aria-pressed={vm.showReplace}
        >
          <Replace className="h-4 w-4" />
        </button>

        {/* Close */}
        <button
          onClick={onClose}
          className="rounded p-1 min-h-[44px] min-w-[44px] flex items-center justify-center text-[var(--color-text-tertiary)] hover:bg-[var(--color-hover)]"
          aria-label={t('nodeSearch.close')}
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      {/* #1048: Replace row */}
      {vm.showReplace && (
        <div className="mt-1 flex items-center gap-2 rounded-xl border border-[var(--glass-border)] bg-[var(--glass-bg-bar)] backdrop-blur-xl px-3 py-2 shadow-xl">
          <Replace className="h-4 w-4 shrink-0 text-[var(--color-text-tertiary)]" />
          <input
            type="text"
            value={vm.replaceText}
            onChange={(e) => vm.setReplaceText(e.target.value)}
            placeholder={t('nodeSearch.replacePlaceholder', 'Replace with...')}
            className="flex-1 bg-transparent text-sm text-[var(--color-text-primary)] placeholder:text-[var(--color-text-tertiary)] outline-none"
            onKeyDown={(e) => e.stopPropagation()}
          />
          <button
            onClick={vm.handleReplace}
            disabled={vm.matches.length === 0}
            className="rounded px-2 py-1 text-xs font-medium text-[var(--color-text-secondary)] hover:bg-[var(--color-hover)] disabled:opacity-30"
            title="Replace current"
          >
            Replace
          </button>
          <button
            onClick={vm.handleReplaceAll}
            disabled={vm.matches.length === 0}
            className="rounded px-2 py-1 text-xs font-medium text-[var(--color-text-secondary)] hover:bg-[var(--color-hover)] disabled:opacity-30 flex items-center gap-1"
            title="Replace all"
          >
            <ReplaceAll className="h-3 w-3" />
            All
          </button>
        </div>
      )}
    </div>
  );
});

export default NodeSearch;
