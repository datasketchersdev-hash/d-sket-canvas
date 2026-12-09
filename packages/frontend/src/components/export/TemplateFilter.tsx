/* eslint-disable react-refresh/only-export-components -- 비-component export 포함; file 분리는 GitLab #1311 Phase-B5 */
/**
 * TemplateFilter — 카테고리 필터 + 검색 + 정렬 + 뷰 모드 UI
 * TemplateGallery.tsx 에서 분리 (#537)
 */

import {
  Search,
  Grid3X3,
  List,
  Globe2,
  Building2,
  Users,
  Clock,
  TrendingUp,
  Briefcase,
  GraduationCap,
  Code2,
  Palette,
  X,
  type LucideIcon,
} from 'lucide-react';

import { Input } from '@d-sket/design-system';
import { cn } from '@/lib/utils';
import type { TemplateCategory } from '@/types/export';

// ── Types ─────────────────────────────────────────────────────────────────────

export type ViewMode   = 'grid' | 'list';
export type FilterMode = 'all' | 'official' | 'community';
/** #89: 정렬 기준 */
export type SortMode   = 'popular' | 'latest';

export interface TemplateFilterProps {
  searchQuery: string;
  onSearchChange: (value: string) => void;
  onClearSearch: () => void;

  filterMode: FilterMode;
  onFilterModeChange: (mode: FilterMode) => void;

  sortMode: SortMode;
  onSortModeChange: (mode: SortMode) => void;

  viewMode: ViewMode;
  onViewModeChange: (mode: ViewMode) => void;

  selectedCategory: string;
  onCategoryChange: (category: string) => void;
}

// ── Static data ───────────────────────────────────────────────────────────────

/** #89: 도메인 카테고리 탭 — 비즈니스/교육/개발/디자인 */
export const DOMAIN_CATEGORIES: Array<{
  value: TemplateCategory | 'all';
  labelKo: string;
  labelEn: string;
  icon: LucideIcon;
}> = [
  { value: 'all',         labelKo: '전체',     labelEn: 'All',         icon: Globe2 },
  { value: 'business',    labelKo: '비즈니스', labelEn: 'Business',    icon: Briefcase },
  { value: 'education',   labelKo: '교육',     labelEn: 'Education',   icon: GraduationCap },
  { value: 'development', labelKo: '개발',     labelEn: 'Development', icon: Code2 },
  { value: 'design',      labelKo: '디자인',   labelEn: 'Design',      icon: Palette },
];

// ── Component ─────────────────────────────────────────────────────────────────

export function TemplateFilter({
  searchQuery,
  onSearchChange,
  onClearSearch,
  filterMode,
  onFilterModeChange,
  sortMode,
  onSortModeChange,
  viewMode,
  onViewModeChange,
  selectedCategory,
  onCategoryChange,
}: TemplateFilterProps) {
  return (
    <div className="space-y-3 mb-4">
      {/* Search */}
      <div className="relative">
        <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-[var(--color-text-tertiary)]" />
        <Input
          type="search"
          placeholder="Search templates..."
          value={searchQuery}
          onChange={(e) => onSearchChange(e.target.value)}
          className="pl-9 pr-9"
          aria-label="Search templates"
        />
        {searchQuery && (
          <button
            onClick={onClearSearch}
            aria-label="Clear search"
            className="absolute right-3 top-1/2 -translate-y-1/2 text-[var(--color-text-tertiary)] hover:text-[var(--color-text-primary)]"
          >
            <X className="h-4 w-4" />
          </button>
        )}
      </div>

      {/* Filter Toggle + Sort + View Mode */}
      <div className="flex items-center justify-between gap-2 flex-wrap">
        {/* Official / Community filter */}
        <div className="flex gap-1 p-1 rounded-lg bg-[var(--color-hover)]">
          {(
            [
              { value: 'all',       label: 'All',       Icon: Globe2 },
              { value: 'official',  label: 'Official',  Icon: Building2 },
              { value: 'community', label: 'Community', Icon: Users },
            ] as const
          ).map(({ value, label, Icon }) => (
            <button
              key={value}
              onClick={() => onFilterModeChange(value)}
              className={cn(
                'flex items-center gap-1.5 px-3 py-1.5 rounded-md text-sm transition-colors',
                filterMode === value
                  ? 'bg-[var(--color-surface)] text-[var(--color-text-primary)] shadow-sm'
                  : 'text-[var(--color-text-secondary)] hover:text-[var(--color-text-primary)]',
              )}
            >
              <Icon className="h-4 w-4" />
              {label}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-2">
          {/* #89: 인기순 / 최신순 정렬 토글 */}
          <div
            className="flex gap-1 p-1 rounded-lg bg-[var(--color-hover)]"
            role="group"
            aria-label="Sort order"
          >
            <button
              onClick={() => onSortModeChange('popular')}
              aria-label="Sort by popular"
              aria-pressed={sortMode === 'popular'}
              className={cn(
                'flex items-center gap-1.5 px-3 py-1.5 rounded-md text-sm transition-colors',
                sortMode === 'popular'
                  ? 'bg-[var(--color-surface)] text-[var(--color-text-primary)] shadow-sm'
                  : 'text-[var(--color-text-secondary)] hover:text-[var(--color-text-primary)]',
              )}
            >
              <TrendingUp className="h-4 w-4" />
              인기순
            </button>
            <button
              onClick={() => onSortModeChange('latest')}
              aria-label="Sort by latest"
              aria-pressed={sortMode === 'latest'}
              className={cn(
                'flex items-center gap-1.5 px-3 py-1.5 rounded-md text-sm transition-colors',
                sortMode === 'latest'
                  ? 'bg-[var(--color-surface)] text-[var(--color-text-primary)] shadow-sm'
                  : 'text-[var(--color-text-secondary)] hover:text-[var(--color-text-primary)]',
              )}
            >
              <Clock className="h-4 w-4" />
              최신순
            </button>
          </div>

          {/* View Mode Toggle */}
          <div className="flex gap-1 p-1 rounded-lg bg-[var(--color-hover)]">
            <button
              onClick={() => onViewModeChange('grid')}
              className={cn(
                'p-1.5 rounded-md transition-colors',
                viewMode === 'grid'
                  ? 'bg-[var(--color-surface)] text-[var(--color-text-primary)] shadow-sm'
                  : 'text-[var(--color-text-tertiary)] hover:text-[var(--color-text-primary)]',
              )}
              title="Grid view"
            >
              <Grid3X3 className="h-4 w-4" />
            </button>
            <button
              onClick={() => onViewModeChange('list')}
              className={cn(
                'p-1.5 rounded-md transition-colors',
                viewMode === 'list'
                  ? 'bg-[var(--color-surface)] text-[var(--color-text-primary)] shadow-sm'
                  : 'text-[var(--color-text-tertiary)] hover:text-[var(--color-text-primary)]',
              )}
              title="List view"
            >
              <List className="h-4 w-4" />
            </button>
          </div>
        </div>
      </div>

      {/* #89: 도메인 카테고리 탭 */}
      <div className="flex gap-1 overflow-x-auto pb-1" role="tablist" aria-label="Template categories">
        {DOMAIN_CATEGORIES.map(({ value, labelKo, icon: Icon }) => (
          <button
            key={value}
            role="tab"
            aria-selected={selectedCategory === value}
            onClick={() => onCategoryChange(value)}
            className={cn(
              'flex items-center gap-1.5 px-3 py-1.5 rounded-full text-sm whitespace-nowrap transition-colors',
              selectedCategory === value
                ? 'bg-[var(--color-button-selected)] text-[color:var(--color-button-selected-foreground)]'
                : 'bg-[var(--color-hover)] text-[var(--color-text-secondary)] hover:text-[var(--color-text-primary)]',
            )}
          >
            <Icon className="h-3.5 w-3.5" />
            {labelKo}
          </button>
        ))}
      </div>
    </div>
  );
}
