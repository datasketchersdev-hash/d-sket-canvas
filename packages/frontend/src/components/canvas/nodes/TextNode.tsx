import { SnapNodeResizer } from '../SnapNodeResizer';
import { memo } from 'react';
import { type NodeProps } from '@xyflow/react';
import { useTranslation } from 'react-i18next';

import type { CanvasNode, MentionEntry } from '@/types';
import { cn } from '@/lib/utils';
import { useTextNode } from '@/hooks/mvvm/useTextNode';
import { NodeEditingBadge } from '@/components/collaboration/NodeEditingBadge';
import { BaseNodeHandles } from './BaseNodeHandles';
import { MentionBadge } from './MentionBadge';
import { MeetingOpinionList } from './MeetingOpinionList';
import { MeetingAgendaNode } from './MeetingAgendaNode';

/**
 * Text node component for canvas
 * Supports inline editing with double-click
 */
function TextNode({ id, data, selected }: NodeProps<CanvasNode>) {
  const { t } = useTranslation('canvas');
  const vm = useTextNode(id, data);

  return (
    <>
      {/* Resizer - only visible when selected */}
      <SnapNodeResizer
        minWidth={100}
        minHeight={50}
        isVisible={selected}
        lineClassName="!border-primary-500"
        handleClassName="!h-3 !w-3 !rounded !border-2 !border-primary-500 !bg-white"
      />

      {/* Phase 3-A: 팀원 편집 잠금 배지 */}
      <NodeEditingBadge nodeId={id} />

      {/* #1147: Mention count badge + hover tooltip */}
      {(data.mentionCount ?? 0) > 0 && (
        <MentionBadge
          mentionCount={data.mentionCount!}
          mentionSummary={data.mentionSummary as string | undefined}
          mentions={data.mentions as MentionEntry[] | undefined}
        />
      )}

      <div
        className={cn(
          'group min-h-[50px] min-w-[100px] h-full w-full rounded-2xl border p-3 shadow-sm transition-all duration-200 outline-none',
          vm.colorClass,
          vm.roleClass,
          selected
            ? 'ring-2 ring-primary-400/50 shadow-[var(--shadow-node-selected)]'
            : 'hover:shadow-md',
          // #1025: 키보드 포커스 링 (마우스 클릭 시 표시 안 됨)
          'focus-visible:ring-2 focus-visible:ring-primary-500 focus-visible:ring-offset-2',
          // 항목 9: diagramRole 있는 노드에만 추가 호버 ring (layout shift 없는 ring만 사용)
          data.diagramRole && 'hover:ring-1 hover:ring-primary-400/40',
          data.locked && 'cursor-not-allowed opacity-70'
        )}
        role="article"
        aria-label={`Text node: ${vm.text || 'empty'}`}
        aria-current={selected ? 'true' : undefined}
        tabIndex={0}
        data-testid={`node-${id}`}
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
            placeholder={t('nodes.enterText')}
          />
        ) : data.speakerTurns?.length ? (
          <div className="flex h-full min-h-0 flex-col gap-1">
            <div className="shrink-0 border-b border-[var(--color-border)] pb-1 text-base font-bold leading-snug">{data.label || vm.text}</div>
            <div className="flex min-h-0 flex-1 flex-col" onDoubleClick={event => event.stopPropagation()}
              onTouchEnd={event => event.stopPropagation()} onKeyDown={event => event.stopPropagation()}>
              <MeetingOpinionList turns={data.speakerTurns} title={data.label || vm.text} />
            </div>
          </div>
        ) : data.diagramRole ? (
          // 항목 1: diagramRole 있는 노드 — 첫 줄 제목 / 나머지 본문 분리
          // #931: line-clamp 제거, ref로 auto-resize 측정
          <div ref={vm.innerRef} className="h-full w-full overflow-hidden">
            {(() => {
              const lines = vm.text.split('\n');
              const title = lines[0];
              const body = lines.slice(1).join('\n');
              return (
                <>
                  {title && (
                    <div className="font-semibold text-sm break-words">
                      {title}
                    </div>
                  )}
                  {body && (
                    <div className="text-xs text-[var(--color-text-secondary)] mt-1 whitespace-pre-wrap break-words">
                      {body}
                    </div>
                  )}
                  {!title && !body && (
                    <span className="opacity-50 text-sm">{t('nodes.doubleClickToEdit')}</span>
                  )}
                </>
              );
            })()}
          </div>
        ) : (
          // diagramRole 없는 일반 노드 — #931: line-clamp 제거, ref로 auto-resize 측정
          <div ref={vm.innerRef} className="h-full w-full overflow-hidden whitespace-pre-wrap break-words text-sm">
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

export default memo(function CanvasTextNode(props: NodeProps<CanvasNode>) {
  return props.data.meetingAgenda ? <MeetingAgendaNode {...props} /> : <TextNode {...props} />;
});
