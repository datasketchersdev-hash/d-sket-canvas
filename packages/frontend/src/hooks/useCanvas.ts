import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import type { CanvasDocument } from '@/types';
import {
  getCanvas as getCanvasApi,
  updateCanvas as updateCanvasApi,
  createCanvas as createCanvasApi,
  deleteCanvas as deleteCanvasApi,
} from '@/lib/api/canvas';
import { queryKeys } from '@/lib/queryKeys';

/**
 * Hook for fetching a single canvas
 */
export function useCanvas(canvasId: string | undefined) {
  return useQuery({
    queryKey: queryKeys.canvases.detail(canvasId ?? ''),
    queryFn: async () => {
      if (!canvasId) throw new Error('No canvas ID');
      return getCanvasApi(canvasId);
    },
    enabled: !!canvasId,
    staleTime: 1000 * 60 * 5, // 5 minutes — WebSocket handles real-time updates
    gcTime: 1000 * 60 * 10,   // 10 minutes
  });
}

/**
 * Hook for updating a canvas (with optimistic update)
 */
export function useUpdateCanvas() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (canvas: Partial<CanvasDocument> & { id: string }) => {
      return updateCanvasApi(canvas.id, canvas);
    },
    onMutate: async (newData) => {
      const key = queryKeys.canvases.detail(newData.id);
      await queryClient.cancelQueries({ queryKey: key });
      const previousCanvas = queryClient.getQueryData<CanvasDocument>(key);
      queryClient.setQueryData<CanvasDocument>(key, (old) =>
        old ? { ...old, ...newData } : undefined
      );
      return { previousCanvas };
    },
    onError: (_err, newData, context) => {
      // #1084: Only rollback the fields that were optimistically updated,
      // preserving any edits the user made between mutation start and error.
      if (context?.previousCanvas) {
        const prev = context.previousCanvas;
        const mutatedKeys = Object.keys(newData).filter((k) => k !== 'id');
        queryClient.setQueryData<CanvasDocument>(
          queryKeys.canvases.detail(newData.id),
          (current) => {
            if (!current || !prev) return prev;
            const rollback = { ...current };
            for (const key of mutatedKeys) {
              if (key in prev) {
                (rollback as Record<string, unknown>)[key] = (prev as unknown as Record<string, unknown>)[key];
              }
            }
            return rollback;
          },
        );
      }
    },
    onSettled: (_data, _error, variables) => {
      queryClient.invalidateQueries({ queryKey: queryKeys.canvases.detail(variables.id) });
      queryClient.invalidateQueries({ queryKey: queryKeys.canvases.all() });
    },
  });
}

/**
 * Hook for creating a new canvas
 */
export function useCreateCanvas() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (data: { name: string; description?: string }) => {
      return createCanvasApi(data);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: queryKeys.canvases.all() });
    },
  });
}

/**
 * Hook for deleting a canvas
 */
export function useDeleteCanvas() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: deleteCanvasApi,
    onSuccess: (_data, canvasId) => {
      queryClient.removeQueries({ queryKey: queryKeys.canvases.detail(canvasId) });
      queryClient.invalidateQueries({ queryKey: queryKeys.canvases.all() });
    },
  });
}
