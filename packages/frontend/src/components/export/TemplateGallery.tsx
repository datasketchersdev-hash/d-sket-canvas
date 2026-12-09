/**
 * Template Gallery Component
 * Display and browse canvas templates with filtering and search
 */

import { memo, useState, useEffect, useCallback, useRef } from 'react';
import { FileText, Loader2, AlertTriangle } from 'lucide-react';
import { useTranslation } from 'react-i18next';

import { Button } from '@d-sket/design-system';
import { cn } from '@/lib/utils';
import { useExportVM } from '@/hooks/mvvm/useExportVM';
import type { CanvasTemplate, TemplateCategory, TemplateQuery } from '@/types/export';
import { loggers } from '@/lib/logger';
import { TemplateCard, TemplateListItem } from './TemplateCard';
import { TemplateFilter, type ViewMode, type FilterMode, type SortMode } from './TemplateFilter';

export interface TemplateGalleryProps {
  onUseTemplate: (template: CanvasTemplate) => void;
  onCreateTemplate?: () => void;
  /** Phase 3-B: 생성 중인 템플릿 ID (해당 버튼에 로딩 표시) */
  isLoadingTemplateId?: string | null;
  /** #625: 카테고리 필터 초기값 (QuickStart 연동) */
  initialCategory?: string;
  className?: string;
}

/** #89: debounce delay (ms) */
const SEARCH_DEBOUNCE_MS = 300;

/**
 * Template Gallery for browsing and using canvas templates
 */
export const TemplateGallery = memo(function TemplateGallery({
  onUseTemplate,
  onCreateTemplate,
  isLoadingTemplateId,
  initialCategory,
  className,
}: TemplateGalleryProps) {
  const { t } = useTranslation('canvas');
  const [viewMode, setViewMode] = useState<ViewMode>('grid');
  const [filterMode, setFilterMode] = useState<FilterMode>('all');
  const [selectedCategory, setSelectedCategory] = useState<string>(initialCategory ?? 'all');
  const [searchQuery, setSearchQuery] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  /** #89: 인기순/최신순 정렬 토글 */
  const [sortMode, setSortMode] = useState<SortMode>('popular');
  const [loadError, setLoadError] = useState<string | null>(null);

  const searchTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const {
    templates: rawTemplates,
    isLoadingTemplates: isLoading,
    templatePagination: pagination,
    fetchTemplates,
    fetchCategories,
    setTemplateQuery,
  } = useExportVM();
  const templates = rawTemplates ?? [];

  // Fetch initial data
  useEffect(() => {
    let isMounted = true;

    const loadData = async () => {
      try {
        setLoadError(null);
        await Promise.all([fetchCategories(), fetchTemplates()]);
      } catch (error) {
        if (isMounted) {
          loggers.api.error('Failed to fetch template data:', error);
          setLoadError(error instanceof Error ? error.message : 'Unknown error');
        }
      }
    };

    loadData();

    return () => {
      isMounted = false;
    };
  }, [fetchCategories, fetchTemplates]);

  // #89: debounce search input → debouncedSearch
  useEffect(() => {
    if (searchTimerRef.current) clearTimeout(searchTimerRef.current);
    searchTimerRef.current = setTimeout(() => {
      setDebouncedSearch(searchQuery);
    }, SEARCH_DEBOUNCE_MS);

    return () => {
      if (searchTimerRef.current) clearTimeout(searchTimerRef.current);
    };
  }, [searchQuery]);

  // Update query when filters change
  useEffect(() => {
    let isMounted = true;

    const query: TemplateQuery = {
      page: 1,
      limit: 12,
      sortBy: sortMode,
    };

    if (selectedCategory !== 'all') {
      query.category = selectedCategory as TemplateCategory;
    }

    if (debouncedSearch) {
      query.search = debouncedSearch;
    }

    if (filterMode === 'official') {
      query.isOfficial = true;
    } else if (filterMode === 'community') {
      query.isOfficial = false;
      query.isPublic = true;
    }

    setTemplateQuery(query);

    const loadTemplates = async () => {
      try {
        setLoadError(null);
        await fetchTemplates(query);
      } catch (error) {
        if (isMounted) {
          loggers.api.error('Failed to fetch templates:', error);
          setLoadError(error instanceof Error ? error.message : 'Unknown error');
        }
      }
    };

    loadTemplates();

    return () => {
      isMounted = false;
    };
  }, [selectedCategory, debouncedSearch, filterMode, sortMode, fetchTemplates, setTemplateQuery]);

  // Handle search input change
  const handleSearch = useCallback((value: string) => {
    setSearchQuery(value);
  }, []);

  // Handle clear search
  const handleClearSearch = useCallback(() => {
    setSearchQuery('');
    setDebouncedSearch('');
  }, []);

  // Handle page change
  const handlePageChange = useCallback(
    (page: number) => {
      const query: TemplateQuery = {
        page,
        limit: 12,
        sortBy: sortMode,
        category: selectedCategory !== 'all' ? (selectedCategory as TemplateCategory) : undefined,
        search: debouncedSearch || undefined,
        isOfficial: filterMode === 'official' ? true : undefined,
        isPublic: filterMode === 'community' ? true : undefined,
      };
      fetchTemplates(query);
    },
    [selectedCategory, debouncedSearch, filterMode, sortMode, fetchTemplates]
  );

  return (
    <div className={cn('flex flex-col h-full', className)}>
      {/* Header */}
      <div className="flex items-center justify-between mb-4">
        <h2 className="text-lg font-semibold text-[var(--color-text-primary)]">
          Template Gallery
        </h2>
        {onCreateTemplate && (
          <Button variant="primary" size="sm" onClick={onCreateTemplate}>
            Create Template
          </Button>
        )}
      </div>

      {/* Search and Filters */}
      <TemplateFilter
        searchQuery={searchQuery}
        onSearchChange={handleSearch}
        onClearSearch={handleClearSearch}
        filterMode={filterMode}
        onFilterModeChange={setFilterMode}
        sortMode={sortMode}
        onSortModeChange={setSortMode}
        viewMode={viewMode}
        onViewModeChange={setViewMode}
        selectedCategory={selectedCategory}
        onCategoryChange={setSelectedCategory}
      />

      {/* Content */}
      <div className="flex-1 overflow-y-auto">
        {loadError ? (
          <div className="flex flex-col items-center justify-center py-12 text-center gap-3" role="alert">
            <AlertTriangle className="h-12 w-12 text-error-400" />
            <p className="text-sm font-medium text-[var(--color-text-secondary)]">
              {t('templateGallery.error.title')}
            </p>
            <p className="text-xs text-[var(--color-text-tertiary)]">
              {t('templateGallery.error.description')}
            </p>
            <Button variant="outline" size="sm" onClick={() => { setLoadError(null); fetchTemplates(); }}>
              {t('templateGallery.error.retry')}
            </Button>
          </div>
        ) : isLoading ? (
          <div className="flex items-center justify-center py-12" role="status" aria-label={t('templateGallery.loading')}>
            <Loader2 className="h-8 w-8 text-primary-500 animate-spin" />
          </div>
        ) : templates.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-12 text-center">
            <FileText className="h-12 w-12 text-[var(--color-text-tertiary)] mb-3" />
            <p className="text-[var(--color-text-secondary)]">No templates found</p>
            <p className="text-sm text-[var(--color-text-tertiary)] mt-1">
              Try adjusting your search or filters
            </p>
          </div>
        ) : viewMode === 'grid' ? (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {templates.map((template) => (
              <TemplateCard
                key={template.id}
                template={template}
                onUse={onUseTemplate}
                isLoading={isLoadingTemplateId === template.id}
              />
            ))}
          </div>
        ) : (
          <div className="space-y-2">
            {templates.map((template) => (
              <TemplateListItem
                key={template.id}
                template={template}
                onUse={onUseTemplate}
                isLoading={isLoadingTemplateId === template.id}
              />
            ))}
          </div>
        )}
      </div>

      {/* Pagination */}
      {pagination.totalPages > 1 && (
        <div className="flex items-center justify-center gap-2 mt-4 pt-4 border-t border-[var(--color-border)]">
          <Button
            variant="outline"
            size="sm"
            onClick={() => handlePageChange(pagination.page - 1)}
            disabled={pagination.page <= 1 || isLoading}
          >
            Previous
          </Button>
          <span className="text-sm text-[var(--color-text-secondary)]">
            Page {pagination.page} of {pagination.totalPages}
          </span>
          <Button
            variant="outline"
            size="sm"
            onClick={() => handlePageChange(pagination.page + 1)}
            disabled={pagination.page >= pagination.totalPages || isLoading}
          >
            Next
          </Button>
        </div>
      )}
    </div>
  );
});

export default TemplateGallery;
