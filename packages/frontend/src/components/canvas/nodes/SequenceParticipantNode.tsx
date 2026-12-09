import { SnapNodeResizer } from '../SnapNodeResizer';
import { memo } from 'react';
import { Handle, Position, type NodeProps } from '@xyflow/react';
import { User, Server, Database, Globe } from 'lucide-react';

import type { CanvasNode } from '@/types';
import { cn } from '@/lib/utils';
import { BaseNodeHandles, HANDLE_CLASS } from './BaseNodeHandles';
import { useSequenceParticipantNode } from '@/hooks/mvvm/useSequenceParticipantNode';

type ParticipantType = 'actor' | 'service' | 'database' | 'external';

function ParticipantIcon({ type }: { type: ParticipantType }) {
  const cls = 'h-5 w-5 shrink-0';
  switch (type) {
    case 'actor':    return <User     className={cls} />;
    case 'service':  return <Server   className={cls} />;
    case 'database': return <Database className={cls} />;
    case 'external': return <Globe    className={cls} />;
  }
}

/**
 * Sequence Diagram Participant Node.
 *
 * Renders:
 *   - Top box: icon + participant name
 *   - Lifeline: dashed vertical line extending downward (500 px, overflow visible)
 *
 * `data.participantType` controls icon and color scheme.
 *
 * #782: 더블클릭으로 참가자 이름(data.label/text) 인라인 편집 지원 추가.
 */
function SequenceParticipantNode({ id, data, selected }: NodeProps<CanvasNode>) {
  const {
    t,
    participantType,
    isEditing,
    setIsEditing,
    text,
    setText,
    inputRef,
    handleBlur,
    handleKeyDown,
    handleDoubleTap,
    boxColor,
    lifelineTailwind,
  } = useSequenceParticipantNode({ id, data });

  return (
    <>
      <SnapNodeResizer
        minWidth={120}
        minHeight={56}
        isVisible={selected}
        lineClassName="!border-primary-500"
        handleClassName="!h-3 !w-3 !rounded !border-2 !border-primary-500 !bg-white dark:!bg-gray-700"
      />

      {/* Outer wrapper: allows lifeline to overflow */}
      <div
        // 항목 9: sequence 노드 hover 떠오르는 효과
        className="group relative flex flex-col items-center"
        style={{ overflow: 'visible' }}
        role="article"
        tabIndex={0}
        aria-current={selected ? "true" : undefined}
        aria-label={`Sequence participant: ${data.text || t('nodes.sequenceDefaultParticipant')}`}
      >
        {/* Participant box */}
        <div
          className={cn(
            'flex items-center gap-2 rounded-lg border-2 px-3 py-2 font-bold text-sm',
            'transition-all duration-200 whitespace-nowrap',
            boxColor,
            // 항목 2: 선택 시 glow 효과
            selected
              ? 'ring-2 ring-primary-400/50 shadow-[var(--shadow-node-selected)]'
              : ''
          )}
          onDoubleClick={() => setIsEditing(true)}
          onTouchEnd={handleDoubleTap}
        >
          <BaseNodeHandles positions={['top']} />

          <ParticipantIcon type={participantType} />
          {isEditing ? (
            <input
              ref={inputRef}
              type="text"
              value={text}
              onChange={(e) => setText(e.target.value)}
              onBlur={handleBlur}
              onKeyDown={handleKeyDown}
              className="w-32 bg-transparent text-sm font-bold outline-none"
            />
          ) : (
            /* 항목 6: 텍스트 말줄임 */
            <span className="line-clamp-1 max-w-[160px]">{data.text || data.participantName || data.label || t('nodes.sequenceDefaultParticipant')}</span>
          )}

          {/* Bottom handle for message arrows — always visible, offset to box edge */}
          <Handle
            type="source"
            position={Position.Bottom}
            id="bottom"
            className={cn(HANDLE_CLASS, '!opacity-100')}
            style={{ bottom: -6 }}
          />
          <Handle
            type="target"
            position={Position.Bottom}
            id="bottom"
            className={cn(HANDLE_CLASS, '!opacity-100')}
            style={{ bottom: -6 }}
          />
        </div>

        {/* 항목 10: SVG 점선 생명선 — strokeDasharray '4 6' + 타입별 색상 (currentColor) */}
        {(() => {
          const h = data.lifelineHeight ?? 500;
          return (
            <svg
              width="2"
              height={h}
              style={{ marginTop: 0, display: 'block' }}
              aria-hidden="true"
              overflow="visible"
              className={lifelineTailwind}
            >
              <line
                x1="1"
                y1="0"
                x2="1"
                y2={h}
                stroke="currentColor"
                strokeWidth="2"
                strokeDasharray="4 6"
              />
            </svg>
          );
        })()}
      </div>
    </>
  );
}

export default memo(SequenceParticipantNode);
