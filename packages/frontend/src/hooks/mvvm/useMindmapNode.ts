/**
 * useMindmapNode — ViewModel for MindmapNode (#1240)
 *
 * Extracts all logic from MindmapNode:
 * - collapsed state (from node data)
 * - updateNode from canvasStore
 * - inline editing via useMindmapNodeEdit
 * - derived values: level, depth, color, rawText, emoji, displayText
 * - toggleCollapse handler
 * - sharedEditProps memo
 */
import { useMemo, useCallback } from 'react';
import type { NodeProps } from '@xyflow/react';

import type { CanvasNode } from '@/types';
import { useCanvasStore } from '@/store/canvasStore';
import { getColor, splitEmoji, type MindmapLevel } from '@/components/canvas/nodes/mindmapUtils';
import { useMindmapNodeEdit } from '@/hooks/mvvm/useMindmapNodeEdit';

export function useMindmapNode({ id, data, type }: Pick<NodeProps<CanvasNode>, 'id' | 'data' | 'type'>) {
  const collapsed = (data as { collapsed?: boolean }).collapsed ?? false;
  const updateNode = useCanvasStore((s) => s.updateNode);

  const editProps = useMindmapNodeEdit({ id, data });

  const level: MindmapLevel =
    (data.mindmapLevel as MindmapLevel | undefined) ??
    (type === 'mindmap-root' ? 'root' : type === 'mindmap-leaf' ? 'leaf' : 'branch');

  const depth = data.depth ?? (level === 'root' ? 0 : level === 'branch' ? 1 : 2);
  const color = getColor(data.color);
  const rawText = data.text || data.label || '';
  const { emoji, rest: displayText } = splitEmoji(rawText);

  const toggleCollapse = useCallback(
    (e: React.MouseEvent) => {
      e.stopPropagation();
      updateNode(id, { data: { ...data, collapsed: !collapsed } } as Parameters<typeof updateNode>[1]);
    },
    [id, data, collapsed, updateNode],
  );

  const sharedEditProps = useMemo(
    () => ({
      isEditing: editProps.isEditing,
      editText: editProps.editText,
      setEditText: editProps.setEditText,
      textareaRef: editProps.textareaRef,
      handleDoubleClick: editProps.handleDoubleClick,
      handleDoubleTap: editProps.handleDoubleTap,
      handleBlur: editProps.handleBlur,
      handleKeyDown: editProps.handleKeyDown,
    }),
    [editProps],
  );

  return {
    collapsed,
    level,
    depth: depth as number,
    color,
    rawText,
    emoji,
    displayText,
    toggleCollapse,
    sharedEditProps,
  };
}
