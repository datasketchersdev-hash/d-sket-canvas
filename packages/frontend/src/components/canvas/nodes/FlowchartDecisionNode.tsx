/**
 * FlowchartDecisionNode — #1227 MVVM View
 *
 * View 전용: useFlowchartDecisionNode ViewModel 훅에서 반환된 state/callbacks만 사용.
 * 비즈니스 로직(텍스트 동기화, 높이 확장, 포커스) 없음.
 *
 * #798: 인라인 편집 패턴:
 *   - 다이아몬드 배경(clip-path)과 텍스트 레이어 분리
 *     → textarea가 clip-path에 잘리지 않음
 */

import { SnapNodeResizer } from '../SnapNodeResizer';
import { memo } from 'react';
import { type NodeProps } from '@xyflow/react';
import { useTranslation } from 'react-i18next';

import type { CanvasNode } from '@/types';
import { cn } from '@/lib/utils';
import { NodeEditingBadge } from '@/components/collaboration/NodeEditingBadge';
import { BaseNodeHandles } from './BaseNodeHandles';
import { useFlowchartDecisionNode } from '@/hooks/mvvm/useFlowchartDecisionNode';

function FlowchartDecisionNode({ id, data, selected }: NodeProps<CanvasNode>) {
  const { t } = useTranslation('canvas');

  const vm = useFlowchartDecisionNode(id, data);

  return (
    <>
      <SnapNodeResizer
        minWidth={120}
        minHeight={80}
        isVisible={selected}
        lineClassName="!border-primary-500"
        handleClassName="!h-3 !w-3 !rounded !border-2 !border-primary-500 !bg-white dark:!bg-gray-700"
      />

      <NodeEditingBadge nodeId={id} />

      {/*
       * Outer container: keeps React Flow sizing + handles double-click.
       * Uses position:relative so the text overlay can be absolutely centred.
       */}
      <div
        ref={vm.outerRef}
        className="group relative h-full w-full transition-shadow duration-150 hover:shadow-lg"
        role="article"
        tabIndex={0}
        aria-current={selected ? "true" : undefined}
        aria-label={`Decision: ${data.text || 'empty'}`}
        onDoubleClick={vm.handleDoubleClick}
        onTouchEnd={vm.handleDoubleTap}
      >
        <BaseNodeHandles />

        {/*
         * Diamond background — clip-path here, text is NOT inside this div.
         * Separating background from content prevents textarea from being
         * clipped to the polygon, which was the core UX bug (#798).
         */}
        <div
          aria-hidden="true"
          className={cn(
            'h-full w-full',
            'bg-amber-100 dark:bg-amber-900/30',
            'border-2 border-amber-400 dark:border-amber-500',
            'transition-all duration-200',
            selected
              ? 'ring-2 ring-primary-400/50 shadow-[var(--shadow-node-selected)]'
              : ''
          )}
          style={{ clipPath: 'polygon(50% 0%, 100% 50%, 50% 100%, 0% 50%)' }}
        />

        {/*
         * Text / editing overlay — absolutely centred, NOT clipped.
         * px-[28%] keeps content within the diamond's inscribed rectangle.
         */}
        <div className="pointer-events-none absolute inset-0 flex items-center justify-center px-[28%]">
          {vm.isEditing ? (
            <textarea
              ref={vm.textareaRef}
              value={vm.text}
              onChange={(e) => vm.setText(e.target.value)}
              onBlur={vm.handleBlur}
              onKeyDown={vm.handleKeyDown}
              // nodrag: prevent React Flow from dragging the node while typing
              // nowheel: prevent canvas zoom when scrolling inside textarea
              className="nodrag nowheel pointer-events-auto w-full resize-none bg-transparent text-center text-sm font-medium text-amber-900 outline-none dark:text-amber-100"
              rows={Math.max(1, vm.text.split('\n').length)}
            />
          ) : (
            <span className="w-full select-none text-center text-sm font-medium leading-tight text-amber-900 dark:text-amber-100">
              {data.text || (
                <span className="opacity-50">{t('nodes.doubleClickToEdit')}</span>
              )}
            </span>
          )}
        </div>
      </div>
    </>
  );
}

export default memo(FlowchartDecisionNode);
