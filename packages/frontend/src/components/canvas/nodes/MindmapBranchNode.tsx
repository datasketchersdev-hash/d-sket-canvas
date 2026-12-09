import { SnapNodeResizer } from '../SnapNodeResizer';
/**
 * MindmapBranchNode (#800)
 *
 * Extracted from MindmapNode.tsx.
 * Branch 1st (depth ≤ 1): pill, solid color bg + white text, 16px
 * Branch 2nd (depth = 2): light bg + color border, 14px
 */

import type * as React from 'react';
import {} from '@xyflow/react';
import { ChevronRight, ChevronDown } from 'lucide-react';

import { cn } from '@/lib/utils';
import { BaseNodeHandles } from './BaseNodeHandles';
import { useMindmapBranchNode } from '@/hooks/mvvm/useMindmapBranchNode';

interface MindmapBranchNodeProps {
  depth: number;
  color: string;
  rawText: string;
  emoji: string | null;
  displayText: string;
  selected: boolean;
  collapsed: boolean;
  toggleCollapse: (e: React.MouseEvent) => void;
  isEditing: boolean;
  editText: string;
  setEditText: (text: string) => void;
  textareaRef: React.RefObject<HTMLTextAreaElement>;
  handleDoubleClick: () => void;
  handleDoubleTap: (e: React.TouchEvent) => void;
  handleBlur: () => void;
  handleKeyDown: (e: React.KeyboardEvent) => void;
}

export function MindmapBranchNode({
  depth,
  color,
  rawText,
  emoji,
  displayText,
  selected,
  collapsed,
  toggleCollapse,
  isEditing,
  editText,
  setEditText,
  textareaRef,
  handleDoubleClick,
  handleDoubleTap,
  handleBlur,
  handleKeyDown,
}: MindmapBranchNodeProps) {
  const { t } = useMindmapBranchNode();

  // ── Branch 1st (depth ≤ 1): pill, solid color bg ─────────────────────────
  if (depth <= 1) {
    return (
      <>
        <SnapNodeResizer
          minWidth={80}
          minHeight={36}
          isVisible={selected}
          lineClassName="!border-primary-500"
          handleClassName="!h-2.5 !w-2.5 !rounded !border-2 !border-primary-500 !bg-white dark:!bg-gray-700"
        />
        <div
          className={cn(
            'flex h-full w-full items-center justify-center',
            'rounded-full px-5 py-2 text-white font-semibold text-base',
            'shadow-md transition-all duration-300',
            'hover:shadow-lg hover:brightness-110',
            selected && 'ring-2 ring-white/40',
          )}
          style={{ backgroundColor: color }}
          role="article"
        tabIndex={0}
        aria-current={selected ? "true" : undefined}
          aria-label={`Mindmap branch: ${rawText}`}
          onDoubleClick={handleDoubleClick}
          onTouchEnd={handleDoubleTap}
        >
          <BaseNodeHandles positions={['top', 'bottom', 'left', 'right']} />
          {isEditing ? (
            <textarea
              ref={textareaRef}
              value={editText}
              onChange={(e) => setEditText(e.target.value)}
              onBlur={handleBlur}
              onKeyDown={handleKeyDown}
              className="nodrag nowheel w-full resize-none bg-transparent text-center text-white font-semibold text-base outline-none"
              placeholder={t('nodes.enterText')}
              rows={1}
            />
          ) : (
            <span className="overflow-hidden text-center">
              {emoji && <span className="mr-1.5 text-lg">{emoji}</span>}
              <span className="line-clamp-2">{displayText || rawText || t('nodes.mindmapDefaultBranch')}</span>
            </span>
          )}
          <button
            onClick={toggleCollapse}
            className="absolute -right-1.5 top-1/2 -translate-y-1/2 flex h-4 w-4 items-center justify-center rounded-full bg-white/90 dark:bg-gray-700/90 shadow text-gray-600 dark:text-gray-300 hover:bg-white dark:hover:bg-gray-700"
            title={collapsed ? t('nodes.mindmapExpand') : t('nodes.mindmapCollapse')}
          >
            {collapsed ? <ChevronRight className="h-2.5 w-2.5" /> : <ChevronDown className="h-2.5 w-2.5" />}
          </button>
        </div>
      </>
    );
  }

  // ── Branch 2nd (depth = 2): light bg + color border ──────────────────────
  return (
    <>
      <SnapNodeResizer
        minWidth={70}
        minHeight={30}
        isVisible={selected}
        lineClassName="!border-primary-500"
        handleClassName="!h-2 !w-2 !rounded !border-2 !border-primary-500 !bg-white dark:!bg-gray-700"
      />
      <div
        className={cn(
          'flex h-full w-full items-center justify-center',
          'rounded-lg border-2 px-4 py-1.5 text-sm font-medium',
          'shadow-sm transition-all duration-300',
          'hover:shadow-md',
          selected && 'ring-2 ring-primary-400/40',
        )}
        style={{
          borderColor: color,
          backgroundColor: `${color}15`,
          color: color,
        }}
        role="article"
        aria-label={`Mindmap sub-branch: ${rawText}`}
        onDoubleClick={handleDoubleClick}
        onTouchEnd={handleDoubleTap}
      >
        <BaseNodeHandles positions={['top', 'bottom', 'left', 'right']} />
        {isEditing ? (
          <textarea
            ref={textareaRef}
            value={editText}
            onChange={(e) => setEditText(e.target.value)}
            onBlur={handleBlur}
            onKeyDown={handleKeyDown}
            className="nodrag nowheel w-full resize-none bg-transparent text-center text-sm font-medium outline-none"
            style={{ color }}
            placeholder={t('nodes.enterText')}
            rows={1}
          />
        ) : (
          <span className="overflow-hidden text-center line-clamp-2">
            {emoji && <span className="mr-1">{emoji}</span>}
            {displayText || rawText || t('nodes.mindmapDefaultSubtopic')}
          </span>
        )}
      </div>
    </>
  );
}
