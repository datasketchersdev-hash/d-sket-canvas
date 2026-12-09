/**
 * useCanvasDnD
 * DnD 센서, 핸들러, 드래그 상태 관리 (@dnd-kit/core 기반)
 */

import { useState, useCallback } from 'react';
import {
  MouseSensor,
  TouchSensor,
  useSensor,
  useSensors,
  type DragStartEvent,
  type DragEndEvent,
  type Modifier,
} from '@dnd-kit/core';
import { useQueryClient } from '@tanstack/react-query';
import { folderApi } from '@/lib/api/folder';
import { queryKeys } from '@/lib/queryKeys';
import { logger } from '@/lib/logger';
import { toast } from '@/store/toastStore';
import { getErrorMessage } from '@/lib/errors';

// ─── Modifier ────────────────────────────────────────────────────────────────

/**
 * Custom modifier: 카드 좌상단 모서리가 커서에 스냅
 */
export const snapTopLeftToCursor: Modifier = ({ transform, activatorEvent, draggingNodeRect }) => {
  if (!draggingNodeRect || !activatorEvent) return transform;

  const event = activatorEvent as PointerEvent;
  const offsetX = event.clientX - draggingNodeRect.left;
  const offsetY = event.clientY - draggingNodeRect.top;

  return {
    ...transform,
    x: transform.x + offsetX,
    y: transform.y + offsetY,
  };
};

// ─── Types ───────────────────────────────────────────────────────────────────

export interface ActiveDrag {
  canvasId: string;
  canvasName: string;
}

export interface UseCanvasDnDOptions {
  /** API adapter: 캔버스 이동 API */
  moveCanvasToFolder?: (canvasId: string, folderId: string | null) => Promise<void>;
  /** 캐싱 무효화 범위 */
  canvasesQueryKey?: () => readonly unknown[];
  foldersQueryKey?: () => readonly unknown[];
  /** 낙관적 업데이트가 적용될 쿼리 데이터 구조를 변환할 때만 사용 */
  buildOptimisticCanvasesData?: (
    old: { canvases?: { id: string; folderId?: string | null }[] } | undefined,
    canvasId: string,
    folderId: string | null,
  ) => { canvases?: { id: string; folderId?: string | null }[] } | undefined;
}

export interface UseCanvasDnDReturn {
  sensors: ReturnType<typeof useSensors>;
  activeDrag: ActiveDrag | null;
  /** 드래그 직후 클릭 차단 플래그 */
  hadDrag: boolean;
  handleDragStart: (event: DragStartEvent) => void;
  handleDragEnd: (event: DragEndEvent) => Promise<void>;
  handleDragCancel: () => void;
}

// ─── Hook ────────────────────────────────────────────────────────────────────

export function useCanvasDnD(
  t: (key: string, ...args: unknown[]) => string,
  options: UseCanvasDnDOptions = {},
): UseCanvasDnDReturn {
  const queryClient = useQueryClient();
  const {
    moveCanvasToFolder = folderApi.moveCanvasToFolder,
    canvasesQueryKey = queryKeys.canvases.all,
    foldersQueryKey = queryKeys.folders.all,
    buildOptimisticCanvasesData = (old, canvasId, folderId) =>
      old
        ? {
            ...old,
            canvases: old.canvases?.map((c) =>
              c.id === canvasId ? { ...c, folderId } : c,
            ),
          }
        : old,
  } = options;

  const [activeDrag, setActiveDrag] = useState<ActiveDrag | null>(null);
  // hadDrag: ref 변경은 re-render를 일으키지 않으므로 state 사용
  const [hadDrag, setHadDrag] = useState(false);

  const sensors = useSensors(
    // MouseSensor: 마우스/트랙패드 — 8px 이동 후 드래그 활성화
    useSensor(MouseSensor, { activationConstraint: { distance: 8 } }),
    // TouchSensor: 터치 — 250ms 롱프레스 후 드래그 (스크롤 제스처와 분리)
    useSensor(TouchSensor, { activationConstraint: { delay: 250, tolerance: 5 } }),
  );

  const handleDragStart = useCallback((event: DragStartEvent) => {
    const data = event.active.data.current as
      | { type: string; canvasId: string; canvasName: string }
      | undefined;
    if (data?.type === 'canvas') {
      setActiveDrag({ canvasId: data.canvasId, canvasName: data.canvasName });
      setHadDrag(true);
    }
  }, []);

  const handleDragEnd = useCallback(
    async (event: DragEndEvent) => {
      setActiveDrag(null);
      // 드래그 종료 후 다음 틱에 초기화 — 동일 이벤트 루프의 click 핸들러가 먼저 실행되도록
      setTimeout(() => { setHadDrag(false); }, 0);

      const { active, over } = event;
      if (!over) return;

      const activeData = active.data.current as { type: string; canvasId: string } | undefined;
      const overData = over.data.current as
        | { type: string; folderId: string | null }
        | undefined;

      if (
        activeData?.type === 'canvas' &&
        (overData?.type === 'folder' || overData?.type === 'breadcrumb')
      ) {
        const targetFolderId = overData.folderId ?? null;
        const canvasId = activeData.canvasId;

        const canvasesKey = canvasesQueryKey();
        const foldersKey = foldersQueryKey();
        const prevCanvases = queryClient.getQueryData(canvasesKey);
        const prevFolders = queryClient.getQueryData(foldersKey);

        // Optimistic update
        queryClient.setQueriesData<{
          canvases?: { id: string; folderId?: string | null }[];
        }>({ queryKey: canvasesKey }, (old) => {
          if (!old) return old;
          return buildOptimisticCanvasesData(old, canvasId, targetFolderId);
        });

        try {
          await moveCanvasToFolder(canvasId, targetFolderId);
          queryClient.invalidateQueries({ queryKey: canvasesKey });
          queryClient.invalidateQueries({ queryKey: foldersKey });
          toast.success(t(targetFolderId ? 'dnd.movedToFolder' : 'dnd.movedToHome'));
        } catch (err) {
          logger.error('Failed to move canvas to folder:', err);
          queryClient.setQueryData(canvasesKey, prevCanvases);
          queryClient.setQueryData(foldersKey, prevFolders);
          toast.error(t('dnd.moveFailed'), getErrorMessage(err));
        }
      }
    },
    [queryClient, t],
  );

  const handleDragCancel = useCallback(() => {
    setActiveDrag(null);
    setTimeout(() => { setHadDrag(false); }, 0);
  }, []);

  return {
    sensors,
    activeDrag,
    hadDrag,
    handleDragStart,
    handleDragEnd,
    handleDragCancel,
  };
}
