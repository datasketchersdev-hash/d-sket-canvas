import { SnapNodeResizer } from '../SnapNodeResizer';
import { memo } from 'react';
import { type NodeProps } from '@xyflow/react';
import { Play, Square } from 'lucide-react';

import type { CanvasNode } from '@/types';
import { cn } from '@/lib/utils';
import { BaseNodeHandles } from './BaseNodeHandles';
import { useFlowchartStartEndNode } from '@/hooks/mvvm/useFlowchartStartEndNode';

/**
 * Flowchart Start / End Node — pill shape.
 *
 * Differentiated by `data.flowchartRole`:
 *   'start' → green, bottom handle only
 *   'end'   → red,   top handle only
 *
 * Falls back to node type string ('flowchart-start' / 'flowchart-end') when
 * `data.flowchartRole` is not set.
 *
 * #779: 더블클릭 인라인 편집 지원 추가.
 */
function FlowchartStartEndNode({ id, data, selected, type }: NodeProps<CanvasNode>) {
  const {
    role,
    isStart,
    isEditing,
    setIsEditing,
    text,
    setText,
    inputRef,
    handleBlur,
    handleKeyDown,
    handleDoubleTap,
    colorClass,
    label,
  } = useFlowchartStartEndNode({ id, data, type });

  return (
    <>
      <SnapNodeResizer
        minWidth={100}
        minHeight={44}
        isVisible={selected}
        lineClassName="!border-primary-500"
        handleClassName="!h-3 !w-3 !rounded !border-2 !border-primary-500 !bg-white"
      />

      <div
        className={cn(
          'group flex h-full w-full items-center justify-center',
          'rounded-full border-2 px-6 py-2 font-semibold text-sm',
          // 항목 9: diagramRole 있는 노드 hover 떠오르는 효과
          'transition-shadow duration-150 hover:shadow-lg',
          colorClass,
          // 항목 2: 선택 시 glow 효과
          selected
            ? 'ring-2 ring-primary-400/50 shadow-[var(--shadow-node-selected)]'
            : ''
        )}
        role="article"
        tabIndex={0}
        aria-current={selected ? "true" : undefined}
        aria-label={`Flowchart ${role}: ${label}`}
        onDoubleClick={() => setIsEditing(true)}
        onTouchEnd={handleDoubleTap}
      >
        {/* #928: 4방향 핸들 통일 */}
        <BaseNodeHandles positions={['top', 'bottom', 'left', 'right']} />

        {/* 항목 4: 아이콘 + 텍스트 가로 배치, 항목 6: line-clamp-1 */}
        <span className="flex items-center gap-2">
          {isStart
            ? <Play className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            : <Square className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          }
          {isEditing ? (
            <input
              ref={inputRef}
              type="text"
              value={text}
              onChange={(e) => setText(e.target.value)}
              onBlur={handleBlur}
              onKeyDown={handleKeyDown}
              className="w-24 bg-transparent text-sm font-semibold outline-none text-center"
            />
          ) : (
            <span className="line-clamp-1">{label}</span>
          )}
        </span>
      </div>
    </>
  );
}

export default memo(FlowchartStartEndNode);
