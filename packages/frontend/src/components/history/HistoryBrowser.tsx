/**
 * HistoryBrowser — #1155-4 MVVM View
 *
 * View 전용: useHistoryBrowser ViewModel 훅에서 반환된 state/callbacks만 사용.
 * 비즈니스 로직(필터, 그룹핑, 복원, 무한스크롤) 없음.
 */

import { memo, useCallback, useRef, useEffect, type CSSProperties } from 'react';
import { useTranslation } from 'react-i18next';
import {
  X,
  Search,
  Filter,
  RefreshCw,
  Calendar,
  User,
  ChevronDown,
  ChevronRight,
  Loader2,
  AlertTriangle,
} from 'lucide-react';

import { Button } from '@d-sket/design-system';
import { Input } from '@d-sket/design-system';
import { HistoryEntryItem } from './HistoryEntry';
import { HistoryPreview } from './HistoryPreview';
import { HistoryTimeline } from './HistoryTimeline';
import type { HistoryOperationType } from '@/types/history';
import { cn } from '@/lib/utils';
import { formatDateLabel } from '@/lib/utils/dateGroup';
import { VirtualList } from '@/components/common/VirtualList';
import { useHistoryBrowser, type FlatItem } from '@/hooks/useHistoryBrowser';

interface HistoryBrowserProps {
  canvasId: string;
  isOpen: boolean;
  onClose: () => void;
}

const OPERATION_TYPES: HistoryOperationType[] = [
  'node:create',
  'node:update',
  'node:delete',
  'edge:create',
  'edge:delete',
];

export const HistoryBrowser = memo(function HistoryBrowser({ canvasId, isOpen, onClose }: HistoryBrowserProps) {
  const { t } = useTranslation('editor');
  const vm = useHistoryBrowser({ canvasId, isOpen, onClose });

  // DOM refs (View responsibility — ResizeObserver + scroll)
  const listContainerRef = useRef<HTMLDivElement>(null);

  // vm은 매 렌더마다 새 객체 — 특정 메서드만 deps로 명시하는 패턴(MVVM 가이드).
  // ESLint는 vm 전체를 권장하지만 그렇게 하면 매 렌더 재생성. 의도된 협의.
  useEffect(() => {
    const el = listContainerRef.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => {
      if (e) vm.setListHeight(e.contentRect.height);
    });
    ro.observe(el);
    return () => ro.disconnect();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- vm 메서드 stable 가정 (MVVM)
  }, [vm.setListHeight]);

  const handleNativeScroll = useCallback(
    (e: React.UIEvent<HTMLDivElement>) => {
      const { scrollTop, scrollHeight, clientHeight } = e.currentTarget;
      vm.handleNativeScroll(scrollTop, scrollHeight, clientHeight);
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps -- vm 메서드 stable 가정 (MVVM)
    [vm.handleNativeScroll],
  );

  const renderFlatItem = useCallback(
    (item: FlatItem, _index: number, _style: CSSProperties) => {
      if (item.kind === 'header') {
        const isExpanded = vm.expandedDates.has(item.dateKey);
        return (
          <button
            onClick={() => vm.toggleDateExpanded(item.dateKey)}
            className={cn(
              'w-full flex items-center gap-2 px-3 py-2',
              'text-sm font-medium text-[var(--color-text-secondary)]',
              'hover:bg-[var(--color-hover)] rounded-lg transition-colors',
            )}
          >
            {isExpanded ? <ChevronDown className="w-4 h-4" /> : <ChevronRight className="w-4 h-4" />}
            <span>{formatDateLabel(item.dateKey, t)}</span>
            <span className="ml-auto text-xs text-[var(--color-text-tertiary)]">
              {item.count} {item.count === 1 ? 'change' : 'changes'}
            </span>
          </button>
        );
      }
      return (
        <HistoryEntryItem
          entry={item.entry}
          isCurrent={item.entry.canvasVersion === vm.currentVersion}
          showUserInfo={vm.uniqueUsers.length > 1}
          onRestore={() => vm.handleRestore(item.entry.canvasVersion)}
          onPreview={() => vm.handlePreview(item.entry.canvasVersion)}
        />
      );
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps -- vm 메서드 stable 가정 (MVVM)
    [vm.expandedDates, vm.toggleDateExpanded, vm.currentVersion, vm.uniqueUsers.length, vm.handleRestore, vm.handlePreview, t],
  );

  if (!isOpen) return null;

  return (
    <>
      <div
        className={cn(
          'fixed right-0 top-0 bottom-0 z-40 w-full sm:w-96',
          'bg-[var(--glass-bg-panel)] backdrop-blur-xl border-l border-[var(--glass-border)]',
          'shadow-xl flex flex-col',
          'transform transition-transform duration-300 ease-out',
          isOpen ? 'translate-x-0' : 'translate-x-full'
        )}
      >
        {/* Header */}
        <div className="flex items-center justify-between px-4 py-3 border-b border-[var(--glass-border)]">
          <h2 className="font-semibold text-[var(--color-text-primary)]">
            {t('history.title')}
          </h2>
          <div className="flex items-center gap-1">
            <Button
              variant="ghost"
              size="icon-sm"
              onClick={vm.handleRefresh}
              disabled={vm.isLoading}
              title={t('history.refresh')}
            >
              <RefreshCw className={cn('w-4 h-4', vm.isLoading && 'animate-spin')} />
            </Button>
            <Button
              variant="ghost"
              size="icon-sm"
              onClick={onClose}
              title={t('history.close')}
            >
              <X className="w-4 h-4" />
            </Button>
          </div>
        </div>

        {/* Search and Filter Bar */}
        <div className="px-4 py-3 space-y-3 border-b border-[var(--glass-border)]">
          <div className="relative">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-[var(--color-text-tertiary)]" />
            <Input
              type="text"
              placeholder={t('history.searchPlaceholder')}
              value={vm.filters.searchQuery}
              onChange={(e) => vm.setSearchQuery(e.target.value)}
              className="pl-9"
            />
          </div>

          <div className="flex items-center justify-between">
            <Button
              variant="ghost"
              size="sm"
              onClick={() => vm.setShowFilters(!vm.showFilters)}
              className={cn('gap-2', vm.hasActiveFilters && 'text-primary-500')}
            >
              <Filter className="w-4 h-4" />
              {t('history.filters')}
              {vm.hasActiveFilters && (
                <span className="px-1.5 py-0.5 text-xs bg-primary-100 dark:bg-primary-900 rounded">
                  {t('history.active')}
                </span>
              )}
            </Button>

            {vm.hasActiveFilters && (
              <Button variant="ghost" size="sm" onClick={vm.clearFilters}>
                {t('history.clearAll')}
              </Button>
            )}
          </div>

          {vm.showFilters && (
            <div className="space-y-3 pt-2">
              <div>
                <label className="text-xs font-medium text-[var(--color-text-secondary)] mb-1 block">
                  <User className="w-3 h-3 inline mr-1" />
                  {t('history.filterByUser')}
                </label>
                <select
                  value={vm.filters.userId || ''}
                  onChange={(e) => vm.setUserId(e.target.value || null)}
                  className="w-full px-3 py-1.5 text-sm rounded-lg border border-[var(--color-border)] bg-[var(--color-background)]"
                >
                  <option value="">{t('history.allUsers')}</option>
                  {vm.uniqueUsers.map((user) => (
                    <option key={user.id} value={user.id}>
                      {user.name}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="text-xs font-medium text-[var(--color-text-secondary)] mb-1 block">
                  <Calendar className="w-3 h-3 inline mr-1" />
                  {t('history.filterByType')}
                </label>
                <div className="flex flex-wrap gap-1">
                  {OPERATION_TYPES.map((type) => (
                    <button
                      key={type}
                      onClick={() => vm.toggleTypeFilter(type)}
                      className={cn(
                        'px-2 py-1 text-xs rounded-md border transition-colors',
                        vm.filters.types.includes(type)
                          ? 'bg-primary-100 border-primary-300 text-primary-700 dark:bg-primary-900 dark:border-primary-700 dark:text-primary-300'
                          : 'border-[var(--color-border)] hover:bg-[var(--color-hover)]'
                      )}
                    >
                      {type.split(':')[1]}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Error Banner */}
        {vm.historyLoadError && (
          <div className="mx-3 mt-2 flex items-start gap-2 rounded-lg bg-error-50 px-3 py-2.5 dark:bg-error-900/20">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-error-500" />
            <div className="flex-1 min-w-0">
              <p className="text-xs font-medium text-error-700 dark:text-error-300">{t('history.loadError')}</p>
              <p className="text-xs text-error-600 dark:text-error-400 mt-0.5 truncate">{vm.historyLoadError}</p>
            </div>
            <button
              onClick={vm.handleRetryError}
              className="shrink-0 text-xs font-medium text-error-600 hover:text-error-800 dark:text-error-400 dark:hover:text-error-200 transition-colors"
            >
              {t('history.retry')}
            </button>
          </div>
        )}

        {/* Timeline + History List */}
        <div className="flex flex-1 min-h-0">
          <div className="hidden sm:flex overflow-y-auto border-r border-[var(--glass-border)] w-14 shrink-0">
            <HistoryTimeline
              entries={vm.filteredHistory}
              currentVersion={vm.currentVersion}
              expandedDates={vm.expandedDates}
              onDateClick={vm.toggleDateExpanded}
            />
          </div>

          <div
            ref={listContainerRef}
            onScroll={handleNativeScroll}
            className="flex-1 overflow-hidden"
          >
            {vm.filteredHistory.length === 0 ? (
              <div className="flex flex-col items-center justify-center h-full text-center px-4">
                {vm.isLoading ? (
                  <>
                    <Loader2 className="w-8 h-8 text-[var(--color-text-tertiary)] animate-spin mb-3" />
                    <p className="text-sm text-[var(--color-text-secondary)]">
                      {t('history.loadingHistory')}
                    </p>
                  </>
                ) : vm.hasActiveFilters ? (
                  <>
                    <Search className="w-8 h-8 text-[var(--color-text-tertiary)] mb-3" />
                    <p className="text-sm text-[var(--color-text-secondary)]">
                      {t('history.noMatchingEntries')}
                    </p>
                    <Button variant="ghost" size="sm" onClick={vm.clearFilters} className="mt-2">
                      {t('history.clearFilters')}
                    </Button>
                  </>
                ) : (
                  <>
                    <Calendar className="w-8 h-8 text-[var(--color-text-tertiary)] mb-3" />
                    <p className="text-sm text-[var(--color-text-secondary)]">
                      {t('history.noHistory')}
                    </p>
                    <p className="text-xs text-[var(--color-text-tertiary)] mt-1">
                      {t('history.startEditing')}
                    </p>
                  </>
                )}
              </div>
            ) : (
              <div className="p-2">
                <VirtualList
                  items={vm.flatItems}
                  itemHeight={vm.getItemHeight}
                  containerHeight={vm.listHeight - 16}
                  overscan={5}
                  renderItem={renderFlatItem}
                  getItemKey={vm.getItemKey}
                  onScroll={vm.handleVirtualScroll}
                />

                {vm.hasMore && (
                  <div className="flex justify-center py-4">
                    {vm.isLoading ? (
                      <Loader2 className="w-5 h-5 text-[var(--color-text-tertiary)] animate-spin" />
                    ) : (
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => vm.handleVirtualScroll(Number.MAX_SAFE_INTEGER)}
                      >
                        {t('history.loadMore')}
                      </Button>
                    )}
                  </div>
                )}
              </div>
            )}
          </div>
        </div>

        {/* Footer */}
        <div className="px-4 py-3 border-t border-[var(--glass-border)] bg-[var(--glass-bg-panel)]">
          <div className="flex items-center justify-between text-xs text-[var(--color-text-tertiary)]">
            <span>{t('history.entries', { count: vm.filteredHistory.length })}</span>
            <span>{t('history.currentVersion', { version: vm.currentVersion })}</span>
          </div>
        </div>
      </div>

      {vm.previewVersion !== null && (
        <HistoryPreview
          canvasId={canvasId}
          version={vm.previewVersion}
          isOpen={vm.previewVersion !== null}
          onClose={() => vm.setPreviewVersion(null)}
          onRestore={() => vm.handleRestore(vm.previewVersion as number)}
        />
      )}

      {vm.isRestoring && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50">
          <div className="bg-[var(--color-surface)] rounded-lg px-6 py-4 flex items-center gap-3 shadow-xl">
            <Loader2 className="w-5 h-5 text-primary-500 animate-spin" />
            <span className="text-[var(--color-text-primary)]">
              {t('restoringVersion')}
            </span>
          </div>
        </div>
      )}
    </>
  );
});

export default HistoryBrowser;
