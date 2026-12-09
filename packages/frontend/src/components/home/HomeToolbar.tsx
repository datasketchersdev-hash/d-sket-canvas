/**
 * HomeToolbar — 검색 / 정렬 / 뷰 모드 / 액션 버튼 툴바
 */

import { Search, SortAsc, SortDesc, LayoutGrid, List, FolderPlus, Plus } from 'lucide-react';
import { useTranslation } from 'react-i18next';

import { cn } from '@/lib/utils';
import { Button } from '@d-sket/design-system';
import type { ViewMode } from './types';

type SortBy = 'name' | 'createdAt' | 'updatedAt';
type SortOrder = 'ASC' | 'DESC';

interface HomeToolbarProps {
  searchInput: string;
  onSearchChange: (value: string) => void;
  sortBy: SortBy;
  sortOrder: SortOrder;
  onSort: (newSortBy: SortBy) => void;
  viewMode: ViewMode;
  onViewModeChange: (mode: ViewMode) => void;
  showFolderAction: boolean;
  onCreateFolder: () => void;
  onCreateCanvas: () => void;
  isCreating: boolean;
  isAtLimit: boolean;
}

export function HomeToolbar({
  searchInput,
  onSearchChange,
  sortBy,
  sortOrder,
  onSort,
  viewMode,
  onViewModeChange,
  showFolderAction,
  onCreateFolder,
  onCreateCanvas,
  isCreating,
  isAtLimit,
}: HomeToolbarProps) {
  const { t } = useTranslation('home');

  return (
    <div className="mb-4 flex flex-col gap-3">
      {/* Row 1: Search bar */}
      <div className="relative w-full">
        <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--color-text-tertiary)]" />
        <input
          type="text"
          value={searchInput}
          onChange={(e) => onSearchChange(e.target.value)}
          placeholder={t('search.placeholder')}
          aria-label={t('search.ariaLabel')}
          data-testid="home-search-input"
          className={cn(
            'w-full rounded-xl border border-[var(--glass-border)] bg-[var(--glass-bg-bar)] backdrop-blur-md py-2.5 pl-9 pr-3 text-sm shadow-sm',
            'placeholder:text-[var(--color-text-tertiary)]',
            'focus:border-[var(--color-border-strong)] focus:outline-none',
          )}
        />
      </div>

      {/* Row 2: Controls */}
      <div className="flex items-center gap-2">
        {/* Sort dropdown */}
        <div className="relative flex items-center">
          <select
            value={sortBy}
            onChange={(e) => onSort(e.target.value as SortBy)}
            data-testid="home-sort-select"
            className={cn(
              'appearance-none rounded-lg border border-[var(--glass-border)] bg-[var(--glass-bg-bar)] backdrop-blur-sm py-2 pl-3 pr-8 text-xs font-medium',
              'text-[var(--color-text-secondary)] focus:border-[var(--color-border-strong)] focus:outline-none',
              sortBy !== 'updatedAt' && 'text-primary-500 border-primary-500/50 bg-primary-500/5',
            )}
            aria-label={t('sort.label')}
          >
            <option value="updatedAt">{t('sort.modified')}</option>
            <option value="name">{t('sort.name')}</option>
            <option value="createdAt">{t('sort.created')}</option>
          </select>
          <div className="pointer-events-none absolute right-2 top-1/2 -translate-y-1/2 text-[var(--color-text-tertiary)]">
            {sortOrder === 'ASC' ? <SortAsc className="h-3 w-3" /> : <SortDesc className="h-3 w-3" />}
          </div>
        </div>

        {/* View toggle */}
        <div className="flex items-center rounded-lg border border-[var(--glass-border)] bg-[var(--glass-bg-bar)] backdrop-blur-sm shadow-sm">
          <button
            onClick={() => onViewModeChange('grid')}
            aria-pressed={viewMode === 'grid'}
            className={cn(
              'rounded-l-lg p-2 transition-colors',
              viewMode === 'grid' ? 'bg-[var(--color-button-selected)] text-[var(--color-button-selected-foreground)]' : 'text-[var(--color-text-tertiary)] hover:bg-[var(--color-hover)]',
            )}
            title={t('view.grid')}
            aria-label={t('view.grid')}
          >
            <LayoutGrid className="h-4 w-4" />
          </button>
          <button
            onClick={() => onViewModeChange('list')}
            aria-pressed={viewMode === 'list'}
            className={cn(
              'rounded-r-lg p-2 transition-colors',
              viewMode === 'list' ? 'bg-[var(--color-button-selected)] text-[var(--color-button-selected-foreground)]' : 'text-[var(--color-text-tertiary)] hover:bg-[var(--color-hover)]',
            )}
            title={t('view.list')}
            aria-label={t('view.list')}
          >
            <List className="h-4 w-4" />
          </button>
        </div>

        {/* Spacer */}
        <div className="flex-1" />

        {/* Action buttons */}
        {showFolderAction && (
          <Button variant="ghost" size="sm" className="gap-1.5" onClick={onCreateFolder} aria-label={t('actions.newFolder')} data-testid="home-create-folder-btn">
            <FolderPlus className="h-4 w-4" />
            <span className="hidden sm:inline">{t('actions.newFolder')}</span>
          </Button>
        )}
        <Button
          variant="primary"
          size="sm"
          className="gap-1.5 hidden sm:flex"
          onClick={onCreateCanvas}
          disabled={isCreating || isAtLimit}
          data-testid="home-create-canvas-btn"
        >
          <Plus className="h-4 w-4" />
          <span>{isCreating ? t('actions.creating') : t('actions.newCanvas')}</span>
        </Button>
      </div>
    </div>
  );
}
