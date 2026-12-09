/**
 * HomeLoadingSkeleton — 캔버스/폴더 목록 로딩 스켈레톤
 */

import { cn } from '@/lib/utils';

interface HomeLoadingSkeletonProps {
  viewMode: 'grid' | 'list';
  count?: number;
}

export function HomeLoadingSkeleton({ viewMode, count = 6 }: HomeLoadingSkeletonProps) {
  return (
    <div className={cn(
      viewMode === 'grid'
        ? 'grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4'
        : 'space-y-2',
    )}>
      {Array.from({ length: count }).map((_, i) => (
        <div
          key={i}
          className="animate-pulse rounded-2xl border border-[var(--glass-border)] bg-[var(--glass-bg-panel)] backdrop-blur-xl"
        >
          {viewMode === 'grid' ? (
            <>
              <div className="aspect-video rounded-t-xl bg-[var(--color-border)]" aria-hidden="true" />
              <div className="p-4 space-y-2">
                <div className="h-4 rounded-lg bg-[var(--color-border)] w-3/4" aria-hidden="true" />
                <div className="h-3 rounded-lg bg-[var(--color-border)] w-1/2" aria-hidden="true" />
              </div>
            </>
          ) : (
            <div className="flex items-center gap-4 px-4 py-3" aria-hidden="true">
              <div className="h-10 w-10 flex-shrink-0 rounded-lg bg-[var(--color-border)]" />
              <div className="flex-1 space-y-2 min-w-0">
                <div className="h-4 rounded-lg bg-[var(--color-border)] w-2/5" />
                <div className="h-3 rounded-lg bg-[var(--color-border)] w-1/4" />
              </div>
            </div>
          )}
        </div>
      ))}
    </div>
  );
}
