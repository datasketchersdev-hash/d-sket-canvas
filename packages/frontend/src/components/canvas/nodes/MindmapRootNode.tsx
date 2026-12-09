import { SnapNodeResizer } from '../SnapNodeResizer';
/**
 * MindmapRootNode (#800)
 *
 * Extracted from MindmapNode.tsx.
 * Root: circle 120×120, dark bg, shadow-xl, bold 18px
 */

import type * as React from 'react';
import {} from '@xyflow/react';
import { ChevronRight, ChevronDown } from 'lucide-react';

import { cn } from '@/lib/utils';
import { BaseNodeHandles } from './BaseNodeHandles';
import { useMindmapRootNode } from '@/hooks/mvvm/useMindmapRootNode';

interface MindmapRootNodeProps {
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

export function MindmapRootNode({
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
}: MindmapRootNodeProps) {
  const { t } = useMindmapRootNode();

  return (
    <>
      <SnapNodeResizer
        minWidth={100}
        minHeight={100}
        isVisible={selected}
        lineClassName="!border-primary-500"
        handleClassName="!h-3 !w-3 !rounded-full !border-2 !border-primary-500 !bg-white dark:!bg-gray-700"
      />
      <div
        className={cn(
          'flex h-full w-full items-center justify-center rounded-full',
          'shadow-xl text-white font-bold text-lg text-center',
          'transition-all duration-300 hover:shadow-2xl',
          selected && 'ring-3 ring-white/50 shadow-[var(--shadow-mindmap-root)]',
        )}
        style={{ backgroundColor: color, minWidth: 120, minHeight: 120 }}
        role="article"
        tabIndex={0}
        aria-current={selected ? "true" : undefined}
        aria-label={`Mindmap root: ${rawText}`}
        onDoubleClick={handleDoubleClick}
        onTouchEnd={handleDoubleTap}
      >
        <BaseNodeHandles positions={['top', 'bottom', 'left', 'right']} />
        {isEditing ? (
          <div className="px-4 w-full flex items-center justify-center">
            <textarea
              ref={textareaRef}
              value={editText}
              onChange={(e) => setEditText(e.target.value)}
              onBlur={handleBlur}
              onKeyDown={handleKeyDown}
              className="nodrag nowheel w-full resize-none bg-transparent text-center text-white font-bold text-lg outline-none rounded"
              placeholder={t('nodes.enterText')}
              rows={2}
            />
          </div>
        ) : (
          <span className="px-4 overflow-hidden">
            {emoji && <span className="block text-2xl mb-1">{emoji}</span>}
            <span className="line-clamp-3">{displayText || rawText || t('nodes.mindmapDefaultRoot')}</span>
          </span>
        )}
        {/* Collapse toggle */}
        <button
          onClick={toggleCollapse}
          className="absolute -right-2 -bottom-2 flex h-5 w-5 items-center justify-center rounded-full bg-white dark:bg-gray-700 shadow-md text-gray-600 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-gray-600"
          title={collapsed ? t('nodes.mindmapExpand') : t('nodes.mindmapCollapse')}
        >
          {collapsed ? <ChevronRight className="h-3 w-3" /> : <ChevronDown className="h-3 w-3" />}
        </button>
      </div>
    </>
  );
}
