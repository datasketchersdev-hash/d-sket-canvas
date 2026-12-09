/* eslint-disable react-refresh/only-export-components -- 비-component export 포함; file 분리는 GitLab #1311 Phase-B5 */
/**
 * Drag and Drop Provider
 * Wraps sidebar with DnD context using @dnd-kit
 *
 * #1267: 비즈니스 로직은 useDragDropProvider ViewModel 훅으로 추출.
 * 이 컴포넌트는 vm 결과만 소비하는 View.
 */

import { memo, type ReactNode } from 'react';
import {
  DndContext,
  DragOverlay,
  closestCenter,
} from '@dnd-kit/core';
import { Folder, FileText } from 'lucide-react';

import { cn } from '@/lib/utils';
import { useDragDropProvider, type DropTargetInfo } from '@/hooks/useDragDropProvider';
import type { DragItem } from '@/types';

// ============================================================================
// Types
// ============================================================================

interface DragDropProviderProps {
  children: ReactNode;
}

// ============================================================================
// Context
// ============================================================================

export interface DragDropContextValue {
  isDragging: boolean;
  activeItem: DragItem | null;
  dropTarget: DropTargetInfo | null;
  setDropTarget: (target: DropTargetInfo | null) => void;
}

import { createContext, useContext } from 'react';

const DragDropContext = createContext<DragDropContextValue>({
  isDragging: false,
  activeItem: null,
  dropTarget: null,
  setDropTarget: () => {},
});

export const useDragDropContext = () => useContext(DragDropContext);

// ============================================================================
// Drag Preview Component
// ============================================================================

interface DragPreviewProps {
  item: DragItem;
}

const DragPreview = memo(function DragPreview({ item }: DragPreviewProps) {
  return (
    <div
      className={cn(
        'flex items-center gap-2 rounded-lg border px-3 py-2',
        'bg-[var(--color-surface)] border-primary-500 shadow-lg',
        'pointer-events-none'
      )}
    >
      {item.type === 'folder' ? (
        <Folder className="h-4 w-4 text-primary-500" />
      ) : (
        <FileText className="h-4 w-4 text-[var(--color-text-secondary)]" />
      )}
      <span className="text-sm font-medium text-[var(--color-text-primary)]">
        {item.name}
      </span>
    </div>
  );
});

// ============================================================================
// Provider Component
// ============================================================================

export const DragDropProvider = memo(function DragDropProvider({
  children,
}: DragDropProviderProps) {
  const vm = useDragDropProvider();

  const contextValue: DragDropContextValue = {
    isDragging: vm.activeItem !== null,
    activeItem: vm.activeItem,
    dropTarget: vm.dropTarget,
    setDropTarget: vm.setDropTarget,
  };

  return (
    <DragDropContext.Provider value={contextValue}>
      <DndContext
        sensors={vm.sensors}
        collisionDetection={closestCenter}
        onDragStart={vm.handleDragStart}
        onDragOver={vm.handleDragOver}
        onDragEnd={vm.handleDragEnd}
        onDragCancel={vm.handleDragCancel}
      >
        {children}
        <DragOverlay dropAnimation={null}>
          {vm.activeItem ? <DragPreview item={vm.activeItem} /> : null}
        </DragOverlay>
      </DndContext>
    </DragDropContext.Provider>
  );
});

export default DragDropProvider;
