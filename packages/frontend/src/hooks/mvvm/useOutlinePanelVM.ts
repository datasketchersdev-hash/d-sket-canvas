/**
 * useOutlinePanelVM — ViewModel for OutlinePanel (#1213)
 *
 * Extracts all stateful logic from OutlinePanel:
 * - store selections (nodes, updateNode, setCenter, selectedNodeIds, selectNodes)
 * - editing/collapse/search state
 * - tree memoization
 * - all action handlers
 *
 * Also exports buildTree + OutlineTreeNode for use by OutlineItem sub-component.
 */
import { useState, useCallback, useMemo } from 'react';
import { useReactFlow } from '@xyflow/react';
import { useTranslation } from 'react-i18next';

import {
  useCanvasNodes,
  useCanvasActions,
  useCanvasSelection,
} from '@/store/canvasStore';
import type { CanvasNode } from '@/types';

// ── Types (exported for OutlineItem) ─────────────────────────────────────────

export interface OutlineTreeNode {
  node: CanvasNode;
  children: OutlineTreeNode[];
}

// ── Helpers (exported for OutlineItem) ───────────────────────────────────────

export function buildTree(nodes: CanvasNode[]): OutlineTreeNode[] {
  const childMap = new Map<string | undefined, CanvasNode[]>();

  for (const n of nodes) {
    const parentKey = n.parentId ?? '__root__';
    const list = childMap.get(parentKey) ?? [];
    list.push(n);
    childMap.set(parentKey, list);
  }

  function buildChildren(parentId: string | undefined): OutlineTreeNode[] {
    const key = parentId ?? '__root__';
    const children = childMap.get(key) ?? [];
    return children.map((node) => ({
      node,
      children: buildChildren(node.id),
    }));
  }

  return buildChildren(undefined);
}

// ── Hook ─────────────────────────────────────────────────────────────────────

export function useOutlinePanelVM() {
  const { t } = useTranslation();
  const nodes = useCanvasNodes();
  const { updateNode } = useCanvasActions();
  const { setCenter } = useReactFlow();
  const { selectedNodeIds, selectNodes } = useCanvasSelection();

  const [editingId, setEditingId] = useState<string | null>(null);
  const [collapsedIds, setCollapsedIds] = useState<Set<string>>(new Set());
  const [searchQuery, setSearchQuery] = useState('');

  const tree = useMemo(() => buildTree(nodes), [nodes]);

  const handleSelect = useCallback(
    (id: string) => {
      selectNodes([id]);
      const node = nodes.find((n) => n.id === id);
      if (node) {
        const x = (node.position.x ?? 0) + ((node.measured?.width ?? node.width ?? 200) / 2);
        const y = (node.position.y ?? 0) + ((node.measured?.height ?? node.height ?? 100) / 2);
        setCenter(x, y, { zoom: 1, duration: 300 });
      }
    },
    [nodes, selectNodes, setCenter],
  );

  const handleStartEdit = useCallback((id: string) => {
    setEditingId(id);
  }, []);

  const handleFinishEdit = useCallback(
    (id: string, newText: string) => {
      setEditingId(null);
      const node = nodes.find((n) => n.id === id);
      if (!node) return;

      const trimmed = newText.trim();
      const dataField = node.data.label !== undefined ? 'label'
        : node.data.content !== undefined ? 'content'
        : 'text';

      const currentValue = (node.data[dataField] as string) ?? '';
      if (trimmed === currentValue) return;

      updateNode(id, {
        data: { ...node.data, [dataField]: trimmed },
      });
    },
    [nodes, updateNode],
  );

  const handleCancelEdit = useCallback(() => {
    setEditingId(null);
  }, []);

  const handleToggleCollapse = useCallback((id: string) => {
    setCollapsedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }, []);

  return {
    t,
    nodes,
    tree,
    selectedNodeIds,
    editingId,
    collapsedIds,
    searchQuery,
    setSearchQuery,
    handleSelect,
    handleStartEdit,
    handleFinishEdit,
    handleCancelEdit,
    handleToggleCollapse,
  };
}
