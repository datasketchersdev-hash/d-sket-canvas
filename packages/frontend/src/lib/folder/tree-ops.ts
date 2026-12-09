/**
 * Folder tree pure operations — folderStore에서 분리된 immutable mutators.
 *
 * 모두 새 tree 배열을 반환하는 pure function이라 단위 테스트하기 쉽다.
 * Store는 이들을 호출해서 set({ tree: ... }) 형태로 상태 업데이트한다.
 *
 * EPIC #1312 C, #1315.
 */

import type { Folder, FolderTreeNode, CanvasSummary } from '@/types';

/** ID로 tree 노드 찾기 (재귀) */
export function findFolderNode(
  tree: FolderTreeNode[],
  folderId: string,
): FolderTreeNode | null {
  for (const node of tree) {
    if (node.id === folderId) {
      return node;
    }
    if (node.children.length > 0) {
      const found = findFolderNode(node.children, folderId);
      if (found) return found;
    }
  }
  return null;
}

/** 노드 부분 업데이트 (불변) */
export function updateFolderNode(
  tree: FolderTreeNode[],
  folderId: string,
  updates: Partial<FolderTreeNode>,
): FolderTreeNode[] {
  return tree.map((node) => {
    if (node.id === folderId) {
      return { ...node, ...updates };
    }
    if (node.children.length > 0) {
      return {
        ...node,
        children: updateFolderNode(node.children, folderId, updates),
      };
    }
    return node;
  });
}

/** 노드 삭제 (재귀, 자식까지) */
export function removeFolderNode(
  tree: FolderTreeNode[],
  folderId: string,
): FolderTreeNode[] {
  return tree
    .filter((node) => node.id !== folderId)
    .map((node) => ({
      ...node,
      children: removeFolderNode(node.children, folderId),
    }));
}

/** parentId 위치에 신규 노드 추가. null이면 루트 끝에 추가. */
export function addFolderNode(
  tree: FolderTreeNode[],
  folder: Folder,
  parentId: string | null,
): FolderTreeNode[] {
  const newNode: FolderTreeNode = {
    ...folder,
    children: [],
    canvases: [],
  };

  if (parentId === null) {
    return [...tree, newNode];
  }

  return tree.map((node) => {
    if (node.id === parentId) {
      return {
        ...node,
        children: [...node.children, newNode],
      };
    }
    if (node.children.length > 0) {
      return {
        ...node,
        children: addFolderNode(node.children, folder, parentId),
      };
    }
    return node;
  });
}

/** 폴더 안에 canvas 추가. folderId가 null이면 루트라 tree 변경 없음. */
export function addCanvasToFolder(
  tree: FolderTreeNode[],
  canvas: CanvasSummary,
  folderId: string | null,
): FolderTreeNode[] {
  if (folderId === null) {
    // Canvas at root level - not handled in tree structure
    return tree;
  }

  return tree.map((node) => {
    if (node.id === folderId) {
      return {
        ...node,
        canvases: [...node.canvases, canvas],
      };
    }
    if (node.children.length > 0) {
      return {
        ...node,
        children: addCanvasToFolder(node.children, canvas, folderId),
      };
    }
    return node;
  });
}

/** tree 어디에 있든 canvasId 제거 */
export function removeCanvasFromFolder(
  tree: FolderTreeNode[],
  canvasId: string,
): FolderTreeNode[] {
  return tree.map((node) => ({
    ...node,
    canvases: node.canvases.filter((c) => c.id !== canvasId),
    children: removeCanvasFromFolder(node.children, canvasId),
  }));
}

/** tree 안 모든 folder id 평탄화 */
export function getAllFolderIds(tree: FolderTreeNode[]): string[] {
  const ids: string[] = [];
  for (const node of tree) {
    ids.push(node.id);
    if (node.children.length > 0) {
      ids.push(...getAllFolderIds(node.children));
    }
  }
  return ids;
}

/** 폴더 이름 부분 일치 검색 (case-insensitive) */
export function searchInTree(tree: FolderTreeNode[], query: string): Folder[] {
  const results: Folder[] = [];
  const lowerQuery = query.toLowerCase();

  function traverse(nodes: FolderTreeNode[]) {
    for (const node of nodes) {
      if (node.name.toLowerCase().includes(lowerQuery)) {
        results.push(node);
      }
      if (node.children.length > 0) {
        traverse(node.children);
      }
    }
  }

  traverse(tree);
  return results;
}
