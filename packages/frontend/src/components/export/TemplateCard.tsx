/* eslint-disable react-refresh/only-export-components -- 비-component export 포함; file 분리는 GitLab #1311 Phase-B5 */
/**
 * TemplateCard — 개별 템플릿 카드 컴포넌트 (그리드 뷰 / 리스트 뷰)
 * TemplateGallery.tsx 에서 분리 (#537)
 */

import {
  Grid3X3,
  Layout,
  GitBranch,
  Workflow,
  Network,
  Clock,
  Users,
  FileText,
  Star,
  Crown,
  Briefcase,
  GraduationCap,
  Code2,
  Palette,
  TrendingUp,
  type LucideIcon,
} from 'lucide-react';

import { Button, Badge } from '@d-sket/design-system';
import { cn } from '@/lib/utils';
import type { CanvasTemplate } from '@/types/export';

// ── Shared lookup maps (re-exported for TemplateFilter) ───────────────────────

export const categoryIcons: Record<string, LucideIcon> = {
  diagram:      Layout,
  flowchart:    Workflow,
  mindmap:      GitBranch,
  architecture: Network,
  wireframe:    FileText,
  org_chart:    Users,
  timeline:     Clock,
  other:        Grid3X3,
  business:     Briefcase,
  education:    GraduationCap,
  development:  Code2,
  design:       Palette,
};

export const categoryLabels: Record<string, { en: string; ko: string }> = {
  all:          { en: 'All',          ko: '전체' },
  diagram:      { en: 'Diagram',      ko: '다이어그램' },
  flowchart:    { en: 'Flowchart',    ko: '순서도' },
  mindmap:      { en: 'Mind Map',     ko: '마인드맵' },
  architecture: { en: 'Architecture', ko: '아키텍처' },
  wireframe:    { en: 'Wireframe',    ko: '와이어프레임' },
  org_chart:    { en: 'Org Chart',    ko: '조직도' },
  timeline:     { en: 'Timeline',     ko: '타임라인' },
  other:        { en: 'Other',        ko: '기타' },
  business:     { en: 'Business',     ko: '비즈니스' },
  education:    { en: 'Education',    ko: '교육' },
  development:  { en: 'Development',  ko: '개발' },
  design:       { en: 'Design',       ko: '디자인' },
};

// ── TemplateCard (grid view) ──────────────────────────────────────────────────

export interface TemplateCardProps {
  template: CanvasTemplate;
  onUse: (template: CanvasTemplate) => void;
  /** Phase 3-B: 생성 중인 카드에 로딩 표시 */
  isLoading?: boolean;
}

export function TemplateCard({ template, onUse, isLoading = false }: TemplateCardProps) {
  const Icon = categoryIcons[template.category] || Grid3X3;

  return (
    <div
      className={cn(
        'flex flex-col rounded-xl border border-[var(--color-border)] bg-[var(--color-surface)] overflow-hidden',
        'transition-all duration-200 hover:shadow-md hover:border-primary-300',
      )}
      data-testid="template-card"
    >
      {/* Thumbnail */}
      <div className="aspect-video bg-[var(--color-hover)] relative overflow-hidden">
        {template.thumbnailUrl ? (
          <img
            src={template.thumbnailUrl}
            alt={template.name}
            className="w-full h-full object-cover"
            loading="lazy"
          />
        ) : (
          <div className="flex items-center justify-center h-full">
            <Icon className="h-12 w-12 text-[var(--color-text-tertiary)]" />
          </div>
        )}
        {/* Phase 3-B: Pro 배지 */}
        {template.isPremium && (
          <div className="absolute top-2 left-2 flex items-center gap-1 rounded-full bg-gradient-to-r from-amber-400 to-orange-500 px-2 py-0.5 text-[10px] font-bold text-white shadow">
            <Crown className="h-2.5 w-2.5" />
            Pro
          </div>
        )}
        {template.isOfficial && !template.isPremium && (
          <Badge variant="solid-primary" className="absolute top-2 right-2">
            <Star className="h-3 w-3" />
            Official
          </Badge>
        )}
      </div>

      {/* Content */}
      <div className="flex-1 p-4">
        <div className="flex items-start justify-between gap-2 mb-2">
          <h3 className="font-medium text-[var(--color-text-primary)] line-clamp-1">
            {template.name}
          </h3>
          <div className="flex items-center gap-1 text-xs text-[var(--color-text-tertiary)]">
            <Icon className="h-3 w-3" />
            {categoryLabels[template.category]?.ko || categoryLabels[template.category]?.en || template.category}
          </div>
        </div>
        {template.description && (
          <p className="text-sm text-[var(--color-text-secondary)] line-clamp-2 mb-3">
            {template.description}
          </p>
        )}
        {/* #89: usageCount 표시 */}
        <div className="flex items-center justify-between">
          <span
            className="flex items-center gap-1 text-xs text-[var(--color-text-tertiary)]"
            data-testid="usage-count"
          >
            <TrendingUp className="h-3 w-3" />
            {template.usageCount.toLocaleString()}회 사용
          </span>
          <Button
            variant={template.isPremium ? 'outline' : 'primary'}
            size="xs"
            onClick={() => onUse(template)}
            disabled={isLoading}
            isLoading={isLoading}
            className={cn(
              template.isPremium && 'border-amber-300 text-amber-700 hover:bg-amber-50 dark:border-amber-700 dark:text-amber-400',
            )}
          >
            {!isLoading && (template.isPremium ? <><Crown className="h-3 w-3 mr-1" />Pro</> : '사용')}
          </Button>
        </div>
      </div>
    </div>
  );
}

// ── TemplateListItem (list view) ──────────────────────────────────────────────

export interface TemplateListItemProps {
  template: CanvasTemplate;
  onUse: (template: CanvasTemplate) => void;
  /** Phase 3-B */
  isLoading?: boolean;
}

export function TemplateListItem({ template, onUse, isLoading = false }: TemplateListItemProps) {
  const Icon = categoryIcons[template.category] || Grid3X3;

  return (
    <div
      className={cn(
        'flex items-center gap-4 p-4 rounded-lg border border-[var(--color-border)] bg-[var(--color-surface)]',
        'transition-all duration-200 hover:shadow-md hover:border-primary-300',
      )}
      data-testid="template-list-item"
    >
      {/* Thumbnail */}
      <div className="w-20 h-14 rounded-lg bg-[var(--color-hover)] flex-shrink-0 overflow-hidden">
        {template.thumbnailUrl ? (
          <img
            src={template.thumbnailUrl}
            alt={template.name}
            className="w-full h-full object-cover"
            loading="lazy"
          />
        ) : (
          <div className="flex items-center justify-center h-full">
            <Icon className="h-6 w-6 text-[var(--color-text-tertiary)]" />
          </div>
        )}
      </div>

      {/* Content */}
      <div className="flex-1 min-w-0">
        <div className="flex items-center gap-2 mb-1">
          <h3 className="font-medium text-[var(--color-text-primary)] truncate">
            {template.name}
          </h3>
          {template.isOfficial && (
            <Badge size="sm">
              <Star className="h-3 w-3" />
              Official
            </Badge>
          )}
        </div>
        {template.description && (
          <p className="text-sm text-[var(--color-text-secondary)] truncate">
            {template.description}
          </p>
        )}
      </div>

      {/* Meta */}
      <div className="flex items-center gap-4 flex-shrink-0">
        <div className="text-right">
          <div className="flex items-center gap-1 text-xs text-[var(--color-text-tertiary)]">
            <Icon className="h-3 w-3" />
            {categoryLabels[template.category]?.ko || categoryLabels[template.category]?.en || template.category}
          </div>
          {/* #89: usageCount 표시 */}
          <span
            className="flex items-center gap-1 text-xs text-[var(--color-text-tertiary)] justify-end"
            data-testid="usage-count"
          >
            <TrendingUp className="h-3 w-3" />
            {template.usageCount.toLocaleString()}회 사용
          </span>
        </div>
        <Button
          variant={template.isPremium ? 'outline' : 'primary'}
          size="sm"
          onClick={() => onUse(template)}
          disabled={isLoading}
          isLoading={isLoading}
          className={cn(
            template.isPremium && 'border-amber-300 text-amber-700 hover:bg-amber-50 dark:border-amber-700 dark:text-amber-400',
          )}
        >
          {!isLoading && (template.isPremium ? <><Crown className="h-3.5 w-3.5 mr-1" />Pro</> : '사용')}
        </Button>
      </div>
    </div>
  );
}
