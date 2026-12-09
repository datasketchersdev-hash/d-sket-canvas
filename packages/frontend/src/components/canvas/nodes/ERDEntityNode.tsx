import { SnapNodeResizer } from '../SnapNodeResizer';
import { memo } from 'react';
import { type NodeProps } from '@xyflow/react';
import { Key, Link2, Minus } from 'lucide-react';
import { useTranslation } from 'react-i18next';

import type { CanvasNode } from '@/types';
import { cn } from '@/lib/utils';
import { useERDEntityNode, getTypeColorClass, ERD_EDIT_PLACEHOLDER } from '@/hooks/mvvm/useERDEntityNode';
import { NodeEditingBadge } from '@/components/collaboration/NodeEditingBadge';
import { BaseNodeHandles } from './BaseNodeHandles';

function ERDEntityNode({ id, data, selected }: NodeProps<CanvasNode>) {
  const { t } = useTranslation('canvas');
  const vm = useERDEntityNode(id, data);

  return (
    <>
      <SnapNodeResizer
        minWidth={220}
        minHeight={80}
        isVisible={selected}
        lineClassName="!border-primary-500"
        handleClassName="!h-3 !w-3 !rounded !border-2 !border-primary-500 !bg-white dark:!bg-gray-700"
      />

      {/* 팀원 편집 잠금 배지 */}
      <NodeEditingBadge nodeId={id} />

      <div
        className={cn(
          'group min-w-[220px] h-full w-full rounded-lg border-2 overflow-hidden font-mono text-sm transition-all duration-200',
          'hover:shadow-lg',
          vm.borderClass,
          'bg-[var(--color-surface)]',
          selected
            ? 'ring-2 ring-primary-400/50 shadow-[var(--shadow-node-selected)]'
            : '',
          data.locked && 'cursor-not-allowed opacity-70'
        )}
        role="article"
        tabIndex={0}
        aria-current={selected ? "true" : undefined}
        aria-label={`ERD entity: ${vm.entityName}`}
        onDoubleClick={vm.handleDoubleClick}
        onTouchEnd={vm.handleDoubleTap}
      >
        {/* Handles */}
        <BaseNodeHandles />

        {vm.isEditing ? (
          /* ── 편집 모드 ── */
          <div className="flex flex-col h-full">
            {/* 편집 힌트 헤더 */}
            <div className="px-3 py-1.5 bg-slate-100 dark:bg-slate-800 border-b border-slate-200 dark:border-slate-700 text-[10px] text-slate-500 dark:text-slate-400 select-none">
              {t('nodes.erdEditHint')}
            </div>
            <textarea
              ref={vm.textareaRef}
              value={vm.draftText}
              onChange={(e) => vm.setDraftText(e.target.value)}
              onBlur={vm.handleBlur}
              onKeyDown={vm.handleKeyDown}
              placeholder={ERD_EDIT_PLACEHOLDER}
              className={cn(
                'nodrag nowheel flex-1 w-full resize-none bg-[var(--color-surface)]',
                'px-3 py-2 text-xs font-mono text-[var(--color-text-primary)]',
                'outline-none placeholder:text-slate-300 dark:placeholder:text-slate-600',
                'leading-relaxed'
              )}
              aria-label={t('nodes.erdAttributeEditAriaLabel')}
            />
          </div>
        ) : (
          /* ── 뷰 모드 ── */
          <>
            {/* Header */}
            <div className={cn('px-3 py-2 font-bold text-sm tracking-wide line-clamp-1', vm.headerClass)}>
              {vm.entityName}
            </div>

            {/* Attribute rows */}
            <div className="divide-y divide-slate-200 dark:divide-slate-700">
              {vm.attributes.length === 0 ? (
                <div className="px-3 py-2 text-slate-400 dark:text-slate-500 italic text-xs">
                  {t('nodes.erdDoubleClickToEdit')}
                </div>
              ) : (
                vm.attributes.map((attr, i) => (
                  <div
                    key={i}
                    className="flex justify-between items-center gap-2 px-3 py-1.5 hover:bg-slate-50 dark:hover:bg-slate-800/50"
                  >
                    {/* Icon + Name 영역 */}
                    <div className="flex items-center gap-2 min-w-0">
                      <span className="shrink-0 w-4 flex justify-center">
                        {attr.kind === 'pk' ? (
                          <Key className="h-3.5 w-3.5 text-amber-500" aria-label="Primary Key" />
                        ) : attr.kind === 'fk' ? (
                          <Link2 className="h-3.5 w-3.5 text-blue-400" aria-label="Foreign Key" />
                        ) : (
                          <Minus className="h-3.5 w-3.5 text-slate-300 dark:text-slate-600" />
                        )}
                      </span>

                      <span
                        className={cn(
                          'truncate text-xs font-medium text-[var(--color-text-primary)]',
                          attr.kind === 'pk' && 'font-semibold'
                        )}
                      >
                        {attr.name}
                      </span>
                    </div>

                    {/* 타입 — 타입별 색상 */}
                    {attr.type && (
                      <span className={cn('shrink-0 font-mono text-xs ml-auto', getTypeColorClass(attr.type))}>
                        {attr.type}
                      </span>
                    )}
                  </div>
                ))
              )}
            </div>

            {/* 잠금 표시 */}
            {data.locked && data.lockedBy && (
              <div className="absolute -top-6 left-0 rounded bg-warning-500 px-2 py-0.5 text-xs text-white">
                {t('nodes.lockedBy', { userName: data.lockedBy.userName })}
              </div>
            )}
          </>
        )}
      </div>
    </>
  );
}

export default memo(ERDEntityNode);
