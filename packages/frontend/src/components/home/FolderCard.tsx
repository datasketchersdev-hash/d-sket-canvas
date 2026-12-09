/**
 * FolderCard — 폴더 카드 컴포넌트
 * 그리드/리스트 뷰 모두 지원, DnD droppable
 */

import { memo } from 'react';
import { ChevronRight, Folder as FolderIcon } from 'lucide-react';
import { useDroppable } from '@dnd-kit/core';

import { cn, formatRelativeTime } from '@/lib/utils';
import type { Folder } from '@/types';
import type { ViewMode } from './types';

interface FolderCardProps {
  folder: Folder;
  onClick: () => void;
  viewMode: ViewMode;
}

export const FolderCard = memo(function FolderCard({ folder, onClick, viewMode }: FolderCardProps) {
  const { isOver, setNodeRef } = useDroppable({
    id: `folder-${folder.id}`,
    data: { type: 'folder', folderId: folder.id },
  });

  if (viewMode === 'list') {
    return (
      <div ref={setNodeRef}>
        <button
          onClick={onClick}
          className={cn(
            'flex w-full items-center gap-4 rounded-lg border px-4 py-3 text-left transition-all duration-200',
            'border-[var(--glass-border)] bg-[var(--glass-bg-panel)] backdrop-blur-xl shadow-xl',
            'hover:border-primary-500/50 hover:shadow-md',
            isOver && 'border-primary-500 bg-primary-500/10 ring-2 ring-primary-500/30',
          )}
        >
          <div
            className="flex h-10 w-10 items-center justify-center rounded-lg"
            style={{ backgroundColor: folder.color ? `${folder.color}20` : undefined }}
          >
            <FolderIcon className="h-5 w-5" style={{ color: folder.color || 'var(--color-text-secondary)' }} />
          </div>
          <div className="flex-1 min-w-0">
            <h3 className="text-sm font-medium text-[var(--color-text-primary)] truncate">{folder.name}</h3>
            <p className="text-xs text-[var(--color-text-tertiary)]">
              {formatRelativeTime(folder.updatedAt as unknown as string)}
            </p>
          </div>
          <ChevronRight className="h-4 w-4 text-[var(--color-text-tertiary)]" />
        </button>
      </div>
    );
  }

  return (
    <div ref={setNodeRef}>
      <button
        onClick={onClick}
        className={cn(
          'group flex w-full flex-col items-center gap-2 rounded-xl border p-4 transition-all duration-200',
          'border-[var(--glass-border)] bg-[var(--glass-bg-panel)] backdrop-blur-xl shadow-xl',
          'hover:border-primary-500/50 hover:shadow-lg hover:shadow-primary-500/5',
          isOver && 'border-primary-500 bg-primary-500/10 ring-2 ring-primary-500/30 scale-105',
        )}
      >
        <div
          className="flex h-14 w-14 items-center justify-center rounded-xl"
          style={{ backgroundColor: folder.color ? `${folder.color}20` : 'var(--color-background-secondary)' }}
        >
          <FolderIcon className="h-7 w-7" style={{ color: folder.color || 'var(--color-text-secondary)' }} />
        </div>
        <span className="text-sm font-medium text-[var(--color-text-primary)] truncate w-full text-center">
          {folder.name}
        </span>
      </button>
    </div>
  );
});
