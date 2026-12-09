/**
 * useDragDropProvider — #1267 MVVM ViewModel
 *
 * DragDropProvider 컴포넌트의 비즈니스 로직 캡슐화:
 * - dnd-kit sensors (Pointer + Keyboard)
 * - activeItem / dropTarget 상태
 * - drag start/over/end/cancel 핸들러
 *   - drop 대상에 따라 targetParentId 결정 (root/folder/canvas)
 *   - self drop / 폴더 자기 자신 안으로 drop 방어
 *   - moveFolder / moveCanvas 위임
 *
 * View(DragDropProvider.tsx) 는 이 훅 결과만 소비.
 */

import { useCallback, useState } from 'react';
import {
  KeyboardSensor,
  PointerSensor,
  useSensor,
  useSensors,
  type DragStartEvent,
  type DragEndEvent,
  type DragOverEvent,
  type SensorDescriptor,
  type SensorOptions,
} from '@dnd-kit/core';
import { sortableKeyboardCoordinates } from '@dnd-kit/sortable';

import { logger } from '@/lib/logger';
import { useFolderStore } from '@/store/folderStore';
import type { DragItem, DropPosition } from '@/types';

export interface ActiveDragData {
  item: DragItem;
}

export interface DropTargetInfo {
  id: string;
  type: 'folder' | 'canvas' | 'root';
  position: DropPosition;
}

export interface UseDragDropProviderResult {
  sensors: SensorDescriptor<SensorOptions>[];
  activeItem: DragItem | null;
  dropTarget: DropTargetInfo | null;
  setDropTarget: (target: DropTargetInfo | null) => void;
  handleDragStart: (event: DragStartEvent) => void;
  handleDragOver: (event: DragOverEvent) => void;
  handleDragEnd: (event: DragEndEvent) => Promise<void>;
  handleDragCancel: () => void;
}

export function useDragDropProvider(): UseDragDropProviderResult {
  const { moveFolder, moveCanvas } = useFolderStore();

  const [activeItem, setActiveItem] = useState<DragItem | null>(null);
  const [dropTarget, setDropTarget] = useState<DropTargetInfo | null>(null);

  // Configure sensors
  const sensors = useSensors(
    useSensor(PointerSensor, {
      activationConstraint: {
        distance: 8, // Minimum drag distance before activation
      },
    }),
    useSensor(KeyboardSensor, {
      coordinateGetter: sortableKeyboardCoordinates,
    }),
  );

  const handleDragStart = useCallback((event: DragStartEvent) => {
    const { active } = event;
    const data = active.data.current as ActiveDragData | undefined;
    if (data?.item) {
      setActiveItem(data.item);
    }
  }, []);

  const handleDragOver = useCallback((event: DragOverEvent) => {
    const { over } = event;

    if (!over) {
      setDropTarget(null);
      return;
    }

    const overData = over.data.current as
      | {
          type: 'folder' | 'canvas' | 'root';
          accepts?: ('folder' | 'canvas')[];
          position?: DropPosition;
        }
      | undefined;

    if (overData) {
      setDropTarget({
        id: over.id as string,
        type: overData.type,
        position: overData.position || 'inside',
      });
    }
  }, []);

  const handleDragEnd = useCallback(
    async (event: DragEndEvent) => {
      const { active, over } = event;

      setActiveItem(null);
      setDropTarget(null);

      if (!over) return;

      const activeData = active.data.current as ActiveDragData | undefined;
      const overData = over.data.current as
        | {
            type: 'folder' | 'canvas' | 'root';
            parentId?: string | null;
          }
        | undefined;

      if (!activeData?.item || !overData) return;

      const { item } = activeData;
      const targetId = over.id as string;
      const targetType = overData.type;

      // Prevent dropping on self
      if (item.id === targetId) return;

      // Determine target parent
      let targetParentId: string | null = null;

      if (targetType === 'root') {
        targetParentId = null;
      } else if (targetType === 'folder') {
        targetParentId = targetId;
      } else if (targetType === 'canvas') {
        // When dropping on a canvas, use the canvas's parent folder
        targetParentId = overData.parentId ?? null;
      }

      // Prevent circular references (folder being dropped into itself or its children)
      if (item.type === 'folder' && targetParentId === item.id) {
        return;
      }

      try {
        if (item.type === 'folder') {
          await moveFolder(item.id, targetParentId);
        } else {
          await moveCanvas(item.id, targetParentId);
        }
      } catch (error) {
        logger.error('Failed to move item:', error);
      }
    },
    [moveFolder, moveCanvas],
  );

  const handleDragCancel = useCallback(() => {
    setActiveItem(null);
    setDropTarget(null);
  }, []);

  return {
    sensors,
    activeItem,
    dropTarget,
    setDropTarget,
    handleDragStart,
    handleDragOver,
    handleDragEnd,
    handleDragCancel,
  };
}
