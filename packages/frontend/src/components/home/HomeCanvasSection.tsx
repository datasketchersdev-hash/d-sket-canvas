/**
 * HomeCanvasSection — 캔버스 그리드/리스트 섹션 + 페이지네이션
 */

import { useTranslation } from 'react-i18next';

import { cn } from '@/lib/utils';
import { CanvasCard } from './CanvasCard';
import { Pagination } from './Pagination';
import type { CanvasCardData, ViewMode } from './types';

interface HomeCanvasSectionProps {
  canvases: CanvasCardData[];
  viewMode: ViewMode;
  hadDrag: boolean;
  hasFolders: boolean;
  page: number;
  totalPages: number;
  onPageChange: (page: number) => void;
}

export function HomeCanvasSection({
  canvases,
  viewMode,
  hadDrag,
  hasFolders,
  page,
  totalPages,
  onPageChange,
}: HomeCanvasSectionProps) {
  const { t } = useTranslation('home');

  if (canvases.length === 0) return null;

  return (
    <section>
      {hasFolders && (
        <h2 className="mb-3 text-sm font-medium text-[var(--color-text-secondary)]">
          {t('sections.canvases')}
        </h2>
      )}
      <div
        role="list"
        aria-label={t('sections.canvases')}
        className={cn(
          viewMode === 'grid'
            ? 'grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4'
            : 'space-y-2',
        )}
      >
        {canvases.map((canvas) => (
          <CanvasCard key={canvas.id} canvas={canvas} viewMode={viewMode} isDragActive={hadDrag} />
        ))}
      </div>
      <Pagination page={page} totalPages={totalPages} onPageChange={onPageChange} />
    </section>
  );
}
