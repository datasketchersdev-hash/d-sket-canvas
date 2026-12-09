import { SnapNodeResizer } from '../SnapNodeResizer';
import { memo } from 'react';
import { type NodeProps } from '@xyflow/react';
import { useTranslation } from 'react-i18next';

import type { CanvasNode } from '@/types';
import { cn } from '@/lib/utils';
import { useStickyNode } from '@/hooks/mvvm/useStickyNode';
import { NodeEditingBadge } from '@/components/collaboration/NodeEditingBadge';
import { BaseNodeHandles } from './BaseNodeHandles';

/**
 * Sticky note node component for canvas
 * Post-it style note with colored background
 */
function StickyNode({ id, data, selected }: NodeProps<CanvasNode>) {
  const { t } = useTranslation('canvas');
  const vm = useStickyNode(id, data);

  return (
    <>
      {/* Resizer - only visible when selected */}
      <SnapNodeResizer
        minWidth={100}
        minHeight={60}
        isVisible={selected}
        lineClassName="!border-primary-500"
        handleClassName="!h-3 !w-3 !rounded !border-2 !border-primary-500 !bg-white"
      />

      {/* Phase 3-A: 팀원 편집 잠금 배지 */}
      <NodeEditingBadge nodeId={id} />

      <div
        className={cn(
          'group min-h-[60px] min-w-[100px] h-full w-full rounded border-l-4 p-3 shadow-md transition-all duration-200 outline-none',
          vm.colorClass,
          selected && 'ring-2 ring-primary-500 ring-offset-2 ring-offset-[var(--color-background)]',
          // #1025: 키보드 포커스 링
          'focus-visible:ring-2 focus-visible:ring-primary-500 focus-visible:ring-offset-2',
          data.locked && 'cursor-not-allowed opacity-70'
        )}
        role="note"
        aria-label={`Sticky note: ${vm.text || 'empty'}`}
        aria-current={selected ? 'true' : undefined}
        tabIndex={0}
        onDoubleClick={vm.handleDoubleClick}
        onTouchEnd={vm.handleDoubleTap}
        onKeyDown={vm.handleWrapperKeyDown}
      >
        {/* Connection handles - each position has both source and target for bidirectional edges */}
        <BaseNodeHandles />

        {/* Content */}
        {vm.isEditing ? (
          <textarea
            ref={vm.textareaRef}
            value={vm.text}
            onChange={(e) => vm.setText(e.target.value)}
            onBlur={vm.handleBlur}
            onKeyDown={vm.handleKeyDown}
            className="nodrag nowheel h-full w-full resize-none bg-transparent text-sm outline-none"
            placeholder={t('nodes.writeANote')}
          />
        ) : (
          <div className="h-full w-full whitespace-pre-wrap break-words text-sm">
            {vm.text || (
              <span className="opacity-50">{t('nodes.doubleClickToEdit')}</span>
            )}
          </div>
        )}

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

export default memo(StickyNode);
