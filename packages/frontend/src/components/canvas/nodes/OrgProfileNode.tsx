import { SnapNodeResizer } from '../SnapNodeResizer';
import { memo } from 'react';
import { type NodeProps } from '@xyflow/react';

import type { CanvasNode } from '@/types';
import { cn } from '@/lib/utils';
import { NodeEditingBadge } from '@/components/collaboration/NodeEditingBadge';
import { BaseNodeHandles } from './BaseNodeHandles';
import { useOrgProfileNode } from '@/hooks/mvvm/useOrgProfileNode';

/**
 * Org Chart Profile Node — avatar + name + title + department card.
 * 더블클릭(모바일: 더블탭) → textarea 편집 모드
 * 저장 시 첫줄=name, 둘째줄=title, 셋째줄=department 자동 파싱
 */
function OrgProfileNode({ id, data, selected }: NodeProps<CanvasNode>) {
  const {
    t,
    isEditing,
    draftText,
    setDraftText,
    textareaRef,
    parsedName,
    name,
    title,
    department,
    initial,
    avatarClass,
    borderClass,
    handleDoubleClick,
    handleDoubleTap,
    handleBlur,
    handleKeyDown,
  } = useOrgProfileNode({ id, data });

  return (
    <>
      <SnapNodeResizer
        minWidth={140}
        minHeight={80}
        isVisible={selected}
        lineClassName="!border-primary-500"
        handleClassName="!h-3 !w-3 !rounded !border-2 !border-primary-500 !bg-white dark:!bg-gray-700"
      />

      {/* 팀원 편집 잠금 배지 */}
      <NodeEditingBadge nodeId={id} />

      <div
        className={cn(
          'group flex h-full w-full flex-col items-center justify-center gap-2',
          'rounded-xl border-2 overflow-hidden',
          'bg-white dark:bg-slate-900',
          'transition-all duration-200',
          borderClass,
          selected && 'ring-2 ring-primary-500 ring-offset-2 ring-offset-[var(--color-background)]',
          data.locked && 'cursor-not-allowed opacity-70'
        )}
        role="article"
        tabIndex={0}
        aria-current={selected ? "true" : undefined}
        aria-label={`Org profile: ${name}${title ? `, ${title}` : ''}${department ? `, ${department}` : ''}`}
        onDoubleClick={handleDoubleClick}
        onTouchEnd={handleDoubleTap}
      >
        <BaseNodeHandles positions={['top', 'bottom', 'left', 'right']} />

        {isEditing ? (
          /* ── 편집 모드 ── */
          <div className="flex flex-col h-full w-full">
            {/* 편집 힌트 헤더 */}
            <div className="px-3 py-1.5 bg-slate-100 dark:bg-slate-800 border-b border-slate-200 dark:border-slate-700 text-[10px] text-slate-500 dark:text-slate-400 select-none leading-relaxed">
              {t('nodes.orgEditHint')}
            </div>
            <textarea
              ref={textareaRef}
              value={draftText}
              onChange={(e) => setDraftText(e.target.value)}
              onBlur={handleBlur}
              onKeyDown={handleKeyDown}
              placeholder={t('nodes.orgPlaceholder')}
              className={cn(
                'nodrag nowheel flex-1 w-full resize-none',
                'bg-white dark:bg-slate-900',
                'px-3 py-2 text-sm text-slate-800 dark:text-slate-200',
                'outline-none placeholder:text-slate-300 dark:placeholder:text-slate-600',
                'leading-relaxed'
              )}
              aria-label={t('nodes.orgEditAriaLabel')}
            />
          </div>
        ) : (
          /* ── 뷰 모드 ── */
          <div className="flex flex-col items-center justify-center gap-2 px-4 py-3 w-full">
            {/* Avatar circle */}
            <div
              className={cn(
                'flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-base font-bold select-none',
                avatarClass
              )}
              aria-hidden="true"
            >
              {initial}
            </div>

            {/* Name */}
            <div className="text-center font-bold text-sm text-slate-900 dark:text-slate-100 leading-tight">
              {name}
            </div>

            {/* Title */}
            {title && (
              <div className="text-center text-xs text-slate-500 dark:text-slate-400 leading-tight">
                {title}
              </div>
            )}

            {/* Department */}
            {department && (
              <div className="text-center text-[10px] text-slate-400 dark:text-slate-500 leading-tight px-2 py-0.5 bg-slate-100 dark:bg-slate-800 rounded-full">
                {department}
              </div>
            )}

            {/* 빈 상태 힌트 */}
            {!title && !department && !parsedName && (
              <div className="text-[10px] text-slate-300 dark:text-slate-600 select-none">
                {t('nodes.orgDoubleClickToEdit')}
              </div>
            )}

            {/* 잠금 표시 */}
            {data.locked && data.lockedBy && (
              <div className="absolute -top-6 left-0 rounded bg-warning-500 px-2 py-0.5 text-xs text-white">
                {t('nodes.lockedBy', { userName: data.lockedBy.userName })}
              </div>
            )}
          </div>
        )}
      </div>
    </>
  );
}

export default memo(OrgProfileNode);
