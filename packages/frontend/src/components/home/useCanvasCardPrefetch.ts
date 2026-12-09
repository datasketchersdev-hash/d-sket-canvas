import { useCallback } from 'react';
import { useQueryClient } from '@tanstack/react-query';

// eslint-disable-next-line local/no-direct-api-call-in-component -- colocated home VM helper prefetches canvas detail only
import { getCanvas } from '@/lib/api/canvas';
import { queryKeys } from '@/lib/queryKeys';

const CANVAS_DETAIL_STALE_TIME_MS = 1000 * 60 * 5;

/**
 * Home CanvasCard prefetch helper.
 * Hover / focus 시 캔버스 상세 캐시를 미리 적재한다.
 */
export function useCanvasCardPrefetch(canvasId: string, isOverlay: boolean = false) {
  const queryClient = useQueryClient();

  return useCallback(() => {
    if (isOverlay) return;

    queryClient.prefetchQuery({
      queryKey: queryKeys.canvases.detail(canvasId),
      queryFn: () => getCanvas(canvasId),
      staleTime: CANVAS_DETAIL_STALE_TIME_MS,
    });
  }, [queryClient, canvasId, isOverlay]);
}
