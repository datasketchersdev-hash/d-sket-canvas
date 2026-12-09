/**
 * useMoveFolderDialog — MoveFolderDialog ViewModel 훅 (#1265)
 *
 * MVVM Phase 1: sidebar/MoveFolderDialog 비즈 로직을 View에서 분리.
 * - 상태: selectedParentId, expandedIds
 * - 파생: disabledIds, isRootSelected, tree, isLoading, error
 * - 핸들러: handleToggleExpand, handleMove, handleSelectRoot
 */

import { useState, useCallback, useEffect, useMemo } from 'react';
import { logger } from '@/lib/logger';
import { useFolderStore, useFolderTree } from '@/store/folderStore';
import { useCurrentWorkspace } from '@/store/permissionStore';
import type { FolderTreeNode, DragItemType } from '@/types';

// ── helper (순수 함수, View 파일에서 이동) ─────────────────────────────────────

/**
 * Get all descendant folder IDs (to prevent circular moves)
 */
function getDescendantIds(
  tree: FolderTreeNode[],
  folderId: string
): Set<string> {
  const ids = new Set<string>();

  const markChildren = (children: FolderTreeNode[]): void => {
    for (const child of children) {
      ids.add(child.id);
      if (child.children.length > 0) {
        markChildren(child.children);
      }
    }
  };

  const findAndMark = (nodes: FolderTreeNode[]): boolean => {
    for (const node of nodes) {
      if (node.id === folderId) {
        ids.add(node.id);
        if (node.children.length > 0) {
          markChildren(node.children);
        }
        return true;
      }
      if (node.children.length > 0 && findAndMark(node.children)) {
        return true;
      }
    }
    return false;
  };

  findAndMark(tree);
  return ids;
}

// ── ViewModel interface ────────────────────────────────────────────────────────

export interface UseMoveFolderDialogParams {
  isOpen: boolean;
  onClose: () => void;
  itemId: string;
  itemType: DragItemType;
  currentParentId: string | null;
}

export interface UseMoveFolderDialogReturn {
  // store state
  tree: FolderTreeNode[];
  isLoading: boolean;
  error: string | null;
  // local state
  selectedParentId: string | null;
  expandedIds: Set<string>;
  // derived
  disabledIds: Set<string>;
  isRootSelected: boolean;
  // handlers
  handleToggleExpand: (id: string) => void;
  handleMove: () => Promise<void>;
  handleSelectRoot: () => void;
  setSelectedParentId: (id: string | null) => void;
}

// ── hook ──────────────────────────────────────────────────────────────────────

export function useMoveFolderDialog({
  isOpen,
  onClose,
  itemId,
  itemType,
  currentParentId,
}: UseMoveFolderDialogParams): UseMoveFolderDialogReturn {
  const tree = useFolderTree();
  const { moveFolder, moveCanvas, fetchTree, isLoading, error, setError } = useFolderStore();
  const currentWorkspace = useCurrentWorkspace();
  const workspaceId = currentWorkspace?.id;

  const [selectedParentId, setSelectedParentId] = useState<string | null>(null);
  const [expandedIds, setExpandedIds] = useState<Set<string>>(new Set());

  // Fetch tree when dialog opens (in case it hasn't been loaded yet)
  useEffect(() => {
    if (isOpen && workspaceId && tree.length === 0) {
      fetchTree(workspaceId);
    }
  }, [isOpen, workspaceId, tree.length, fetchTree]);

  // Reset state when dialog opens
  useEffect(() => {
    if (isOpen) {
      setSelectedParentId(currentParentId);
      // Expand path to current parent
      const newExpanded = new Set<string>();
      if (currentParentId) {
        const collectAncestors = (nodes: FolderTreeNode[], targetId: string, path: string[] = []): string[] | null => {
          for (const node of nodes) {
            if (node.id === targetId) {
              return path;
            }
            if (node.children.length > 0) {
              const result = collectAncestors(node.children, targetId, [...path, node.id]);
              if (result) return result;
            }
          }
          return null;
        };
        const ancestors = collectAncestors(tree, currentParentId);
        if (ancestors) {
          ancestors.forEach((id) => newExpanded.add(id));
        }
      }
      setExpandedIds(newExpanded);
      setError(null);
    }
  }, [isOpen, currentParentId, tree, setError]);

  // Calculate disabled folder IDs (self and descendants for folders)
  const disabledIds = useMemo(() => {
    if (itemType === 'folder') {
      return getDescendantIds(tree, itemId);
    }
    return new Set<string>();
  }, [tree, itemId, itemType]);

  const handleToggleExpand = useCallback((id: string) => {
    setExpandedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) {
        next.delete(id);
      } else {
        next.add(id);
      }
      return next;
    });
  }, []);

  const handleMove = useCallback(async () => {
    if (selectedParentId === currentParentId) {
      onClose();
      return;
    }

    try {
      if (itemType === 'folder') {
        await moveFolder(itemId, selectedParentId);
      } else {
        await moveCanvas(itemId, selectedParentId);
      }
      onClose();
    } catch (err) {
      logger.error('Failed to move item:', err);
    }
  }, [itemId, itemType, selectedParentId, currentParentId, moveFolder, moveCanvas, onClose]);

  const handleSelectRoot = useCallback(() => {
    setSelectedParentId(null);
  }, []);

  const isRootSelected = selectedParentId === null;

  return {
    tree,
    isLoading,
    error,
    selectedParentId,
    expandedIds,
    disabledIds,
    isRootSelected,
    handleToggleExpand,
    handleMove,
    handleSelectRoot,
    setSelectedParentId,
  };
}
