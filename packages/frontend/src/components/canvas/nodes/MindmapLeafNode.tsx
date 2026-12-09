/**
 * MindmapLeafNode (#800)
 *
 * Extracted from MindmapNode.tsx.
 * Leaf (depth 3+): no box, text + color underline, 13px
 */

import type * as React from 'react';

import { cn } from '@/lib/utils';
import { BaseNodeHandles } from './BaseNodeHandles';
import { useMindmapLeafNode } from '@/hooks/mvvm/useMindmapLeafNode';

interface MindmapLeafNodeProps {
  color: string;
  rawText: string;
  emoji: string | null;
  displayText: string;
  selected: boolean;
  isEditing: boolean;
  editText: string;
  setEditText: (text: string) => void;
  textareaRef: React.RefObject<HTMLTextAreaElement>;
  handleDoubleClick: () => void;
  handleDoubleTap: (e: React.TouchEvent) => void;
  handleBlur: () => void;
  handleKeyDown: (e: React.KeyboardEvent) => void;
}

export function MindmapLeafNode({
  color,
  rawText,
  emoji,
  displayText,
  selected,
  isEditing,
  editText,
  setEditText,
  textareaRef,
  handleDoubleClick,
  handleDoubleTap,
  handleBlur,
  handleKeyDown,
}: MindmapLeafNodeProps) {
  const { t } = useMindmapLeafNode();

  return (
    <>
      <div
        className={cn(
          'flex h-full w-full items-center px-2 py-1',
          'text-[13px] transition-all duration-300',
          'hover:opacity-80',
          selected && 'ring-1 ring-primary-400/30 rounded',
        )}
        style={{ color }}
        role="article"
        tabIndex={0}
        aria-current={selected ? "true" : undefined}
        aria-label={`Mindmap leaf: ${rawText}`}
        onDoubleClick={handleDoubleClick}
        onTouchEnd={handleDoubleTap}
      >
        <BaseNodeHandles positions={['left', 'right']} />
        {isEditing ? (
          <textarea
            ref={textareaRef}
            value={editText}
            onChange={(e) => setEditText(e.target.value)}
            onBlur={handleBlur}
            onKeyDown={handleKeyDown}
            className="nodrag nowheel w-full resize-none bg-transparent text-[13px] outline-none border-b-2 pb-0.5"
            style={{ color, borderColor: `${color}60` }}
            placeholder={t('nodes.enterText')}
            rows={1}
          />
        ) : (
          <span
            className="border-b-2 pb-0.5 overflow-hidden line-clamp-1"
            style={{ borderColor: `${color}60` }}
          >
            {emoji && <span className="mr-1">{emoji}</span>}
            {displayText || rawText || t('nodes.mindmapDefaultDetail')}
          </span>
        )}
      </div>
    </>
  );
}
