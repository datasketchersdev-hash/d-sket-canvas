import { SnapNodeResizer } from '../SnapNodeResizer';
import { memo } from 'react';
import { type NodeProps } from '@xyflow/react';

import type { CanvasNode } from '@/types';
import { cn } from '@/lib/utils';
import { BaseNodeHandles } from './BaseNodeHandles';
import { useFlowchartProcessNode } from '@/hooks/mvvm/useFlowchartProcessNode';

/**
 * Flowchart Process Node — rounded rectangle with left accent border.
 *
 * #33: 전용 컴포넌트로 TextNode에서 분리.
 * - 좌측 blue 보더 (border-l-4)
 * - 인라인 편집 지원
 * - 선택 시 glow 효과
 */
function FlowchartProcessNode({ id, data, selected }: NodeProps<CanvasNode>) {
  const {
    t,
    isEditing,
    setIsEditing,
    text,
    setText,
    textareaRef,
    containerRef,
    handleBlur,
    handleKeyDown,
    handleDoubleTap,
  } = useFlowchartProcessNode({ id, data });

  return (
    <>
      <SnapNodeResizer
        minWidth={120}
        minHeight={44}
        isVisible={selected}
        lineClassName="!border-primary-500"
        handleClassName="!h-3 !w-3 !rounded !border-2 !border-primary-500 !bg-white"
      />

      <div
        ref={containerRef}
        className={cn(
          'group flex h-full w-full items-center overflow-hidden',
          'rounded-lg border-2 border-l-4 border-blue-300 border-l-blue-500',
          'bg-blue-50/80 text-blue-900',
          'dark:border-blue-700 dark:border-l-blue-400 dark:bg-blue-950/40 dark:text-blue-100',
          'px-4 py-2 text-sm font-medium',
          'transition-shadow duration-150 hover:shadow-lg',
          selected
            ? 'ring-2 ring-primary-400/50 shadow-[var(--shadow-node-selected)]'
            : ''
        )}
        onDoubleClick={() => setIsEditing(true)}
        onTouchEnd={handleDoubleTap}
        role="article"
        tabIndex={0}
        aria-current={selected ? "true" : undefined}
        aria-label={`Process: ${data.text || 'empty'}`}
      >
        <BaseNodeHandles />

        {isEditing ? (
          <textarea
            ref={textareaRef}
            value={text}
            onChange={(e) => setText(e.target.value)}
            onBlur={handleBlur}
            onKeyDown={handleKeyDown}
            className="w-full resize-none bg-transparent text-sm outline-none"
            rows={Math.max(1, text.split('\n').length)}
          />
        ) : (
          <span className="w-full whitespace-pre-wrap text-center">
            {data.text || <span className="opacity-50">{t('nodes.flowchartDefaultProcess')}</span>}
          </span>
        )}
      </div>
    </>
  );
}

export default memo(FlowchartProcessNode);
