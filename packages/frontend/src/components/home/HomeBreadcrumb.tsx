/**
 * HomeBreadcrumb — 홈 페이지 브레드크럼 컴포넌트
 * 각 항목은 DnD droppable로 캔버스를 해당 폴더로 이동 가능합니다.
 */

import { ChevronRight, Home as HomeIcon } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { useDroppable } from '@dnd-kit/core';

import { cn } from '@/lib/utils';
import type { BreadcrumbItem } from './types';

interface DroppableBreadcrumbItemProps {
  item: BreadcrumbItem;
  index: number;
  isLast: boolean;
  onNavigate: (id: string | null) => void;
}

function DroppableBreadcrumbItem({ item, index, isLast, onNavigate }: DroppableBreadcrumbItemProps) {
  const { t } = useTranslation('home');
  const { isOver, setNodeRef } = useDroppable({
    id: `breadcrumb-${item.id ?? 'root'}`,
    data: { type: 'breadcrumb', folderId: item.id },
    disabled: isLast,
  });

  return (
    <span ref={setNodeRef} className="flex items-center gap-1 shrink-0">
      {index > 0 && <ChevronRight className="h-4 w-4 text-[var(--color-text-tertiary)]" />}
      <button
        onClick={() => onNavigate(item.id)}
        className={cn(
          'rounded-md px-2 py-1 transition-colors',
          isLast
            ? 'font-medium text-[var(--color-text-primary)]'
            : 'text-[var(--color-text-secondary)] hover:text-[var(--color-text-primary)] hover:bg-[var(--color-hover)]',
          isOver && !isLast && 'bg-primary-500/15 text-primary-500 ring-2 ring-primary-500/30 rounded-md',
        )}
      >
        {index === 0 ? (
          <span className="flex items-center gap-1">
            <HomeIcon className="h-4 w-4" />
            {t('home:breadcrumb.home')}
          </span>
        ) : (
          item.name
        )}
      </button>
    </span>
  );
}

interface HomeBreadcrumbProps {
  items: BreadcrumbItem[];
  onNavigate: (id: string | null) => void;
}

export function HomeBreadcrumb({ items, onNavigate }: HomeBreadcrumbProps) {
  return (
    <nav className="flex items-center gap-1 text-sm overflow-x-auto">
      {items.map((item, index) => (
        <DroppableBreadcrumbItem
          key={item.id ?? 'root'}
          item={item}
          index={index}
          isLast={index === items.length - 1}
          onNavigate={onNavigate}
        />
      ))}
    </nav>
  );
}
