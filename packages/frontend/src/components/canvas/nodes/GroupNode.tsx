/**
 * GroupNode — #1225 MVVM View
 *
 * View 전용: useGroupNode ViewModel 훅에서 반환된 state/callbacks만 사용.
 * 비즈니스 로직(라벨 동기화, 포커스, 리사이즈 bounds 재계산) 없음.
 */

import { SnapNodeResizer } from '../SnapNodeResizer';
import { memo } from 'react';
import { type NodeProps } from '@xyflow/react';
import { useTranslation } from 'react-i18next';

import type { CanvasNode } from '@/types';
import { cn } from '@/lib/utils';
import { BaseNodeHandles } from './BaseNodeHandles';
import { useGroupNode } from '@/hooks/mvvm/useGroupNode';

/**
 * Group node component for canvas
 * Acts as a container for other nodes with a label
 */
function GroupNode({ id, data, selected }: NodeProps<CanvasNode>) {
  const { t } = useTranslation('canvas');
  const vm = useGroupNode(id, data);

  return (
    <>
      {/* Resizer - only visible when selected */}
      {/* FE-GROUP-001 G3: onResizeEnd — 자식 노드 bounds 재계산 */}
      <SnapNodeResizer
        minWidth={300}
        minHeight={300}
        isVisible={selected}
        lineClassName="!border-primary-500"
        handleClassName="!h-3 !w-3 !rounded !border-2 !border-primary-500 !bg-white dark:!bg-gray-700"
        onResizeEnd={vm.handleResizeEnd}
      />

      <div
        className={cn(
          'group min-h-[150px] min-w-[200px] h-full w-full rounded-xl border-2 border-dashed transition-all duration-200',
          vm.colors.border,
          vm.colors.bg,
          selected && 'ring-2 ring-primary-500 ring-offset-2 ring-offset-[var(--color-background)]',
          data.locked && 'cursor-not-allowed opacity-70'
        )}
        role="group"
        aria-label={`Group: ${vm.label || t('nodes.defaultGroupLabel')}`}
        onDoubleClick={vm.handleDoubleClick}
        onTouchEnd={vm.handleDoubleTap}
      >
        {/* Connection handles - each position has both source and target for bidirectional edges */}
        <BaseNodeHandles />

        {/* Group Label */}
        <div className="group-label absolute -top-3 left-4 px-1">
          {vm.isEditing ? (
            <input
              ref={vm.inputRef}
              type="text"
              value={vm.label}
              onChange={(e) => vm.setLabel(e.target.value)}
              onBlur={vm.handleBlur}
              onKeyDown={vm.handleKeyDown}
              className={cn(
                'nodrag nowheel rounded px-2 py-0.5 text-xs font-medium outline-none ring-2 ring-primary-500',
                vm.colors.label
              )}
            />
          ) : (
            <span
              className={cn(
                'cursor-text rounded px-2 py-0.5 text-xs font-medium shadow-sm',
                vm.colors.label
              )}
            >
              {vm.label || t('nodes.defaultGroupLabel')}
            </span>
          )}
        </div>

        {/* Group content area - nodes will be placed inside */}
        <div className="h-full w-full p-4 pt-6">
          {/* This area is intentionally empty to allow child nodes */}
        </div>

        {/* Lock indicator */}
        {data.locked && data.lockedBy && (
          <div className="absolute -top-6 left-0 rounded bg-warning-500 px-2 py-0.5 text-xs text-white">
            {t('nodes.lockedBy', { userName: data.lockedBy.userName })}
          </div>
        )}
      </div>
    </>
  );
}

export default memo(GroupNode);
