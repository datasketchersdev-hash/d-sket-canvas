/**
 * MindmapNode (#80) — Visual upgrade
 *
 * Root: circle 120x120, dark bg, shadow-xl, bold 18px
 * Branch 1st: pill, solid color bg + white text, 16px
 * Branch 2nd: light bg + color border, 14px
 * Leaf 3rd+: no box, text + color underline, 13px
 *
 * 6-color rotation: #4F46E5 #059669 #D97706 #DC2626 #7C3AED #0891B2
 * Collapse/expand toggle, hover branch highlight
 * #205: Inline editing with double-click / mobile double-tap
 *
 * #800: Refactored — Root/Branch/Leaf extracted to sub-components.
 *       Shared logic in mindmapUtils.ts + useMindmapNodeEdit.ts.
 */

import { memo } from 'react';
import { type NodeProps } from '@xyflow/react';

import type { CanvasNode } from '@/types';
import { MindmapRootNode } from './MindmapRootNode';
import { MindmapBranchNode } from './MindmapBranchNode';
import { MindmapLeafNode } from './MindmapLeafNode';
import { useMindmapNode } from '@/hooks/mvvm/useMindmapNode';

function MindmapNode({ id, data, selected, type }: NodeProps<CanvasNode>) {
  const {
    collapsed,
    level,
    depth,
    color,
    rawText,
    emoji,
    displayText,
    toggleCollapse,
    sharedEditProps,
  } = useMindmapNode({ id, data, type });

  if (!data) return null;

  if (level === 'root') {
    return (
      <MindmapRootNode
        color={color}
        rawText={rawText}
        emoji={emoji}
        displayText={displayText}
        selected={!!selected}
        collapsed={collapsed}
        toggleCollapse={toggleCollapse}
        {...sharedEditProps}
      />
    );
  }

  if (level === 'branch') {
    return (
      <MindmapBranchNode
        depth={depth as number}
        color={color}
        rawText={rawText}
        emoji={emoji}
        displayText={displayText}
        selected={!!selected}
        collapsed={collapsed}
        toggleCollapse={toggleCollapse}
        {...sharedEditProps}
      />
    );
  }

  // leaf
  return (
    <MindmapLeafNode
      color={color}
      rawText={rawText}
      emoji={emoji}
      displayText={displayText}
      selected={!!selected}
      {...sharedEditProps}
    />
  );
}

export default memo(MindmapNode);
