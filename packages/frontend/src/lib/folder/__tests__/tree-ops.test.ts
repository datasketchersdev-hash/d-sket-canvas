/**
 * tree-ops Tests — EPIC #1312 C
 */
import { describe, it, expect } from 'vitest';
import {
  findFolderNode,
  updateFolderNode,
  removeFolderNode,
  addFolderNode,
  addCanvasToFolder,
  removeCanvasFromFolder,
  getAllFolderIds,
  searchInTree,
} from '../tree-ops';
import type { Folder, FolderTreeNode, CanvasSummary } from '@/types';

function node(id: string, name: string, children: FolderTreeNode[] = [], canvases: CanvasSummary[] = []): FolderTreeNode {
  return {
    id,
    name,
    workspaceId: 'w1',
    parentId: null,
    children,
    canvases,
  } as FolderTreeNode;
}

function makeFolder(id: string, name: string): Folder {
  return { id, name, workspaceId: 'w1', parentId: null } as Folder;
}

function makeCanvas(id: string, title: string): CanvasSummary {
  return { id, title } as CanvasSummary;
}

const sampleTree: FolderTreeNode[] = [
  node('a', 'Alpha', [
    node('a-1', 'Alpha 1'),
    node('a-2', 'Alpha 2', [node('a-2-1', 'Alpha 2.1')]),
  ]),
  node('b', 'Beta'),
];

describe('findFolderNode', () => {
  it('루트 노드 찾기', () => {
    expect(findFolderNode(sampleTree, 'b')?.name).toBe('Beta');
  });
  it('깊은 자식 노드 찾기', () => {
    expect(findFolderNode(sampleTree, 'a-2-1')?.name).toBe('Alpha 2.1');
  });
  it('없는 ID → null', () => {
    expect(findFolderNode(sampleTree, 'nope')).toBeNull();
  });
});

describe('updateFolderNode', () => {
  it('자식 노드 업데이트 — 불변', () => {
    const updated = updateFolderNode(sampleTree, 'a-1', { name: 'Renamed' });
    expect(findFolderNode(updated, 'a-1')?.name).toBe('Renamed');
    // 원본 변경 없음
    expect(findFolderNode(sampleTree, 'a-1')?.name).toBe('Alpha 1');
  });
});

describe('removeFolderNode', () => {
  it('자식 노드 삭제', () => {
    const result = removeFolderNode(sampleTree, 'a-1');
    expect(findFolderNode(result, 'a-1')).toBeNull();
    expect(findFolderNode(result, 'a-2')?.name).toBe('Alpha 2'); // 형제 보존
  });
  it('루트 노드 삭제', () => {
    const result = removeFolderNode(sampleTree, 'b');
    expect(result).toHaveLength(1);
    expect(result[0].id).toBe('a');
  });
});

describe('addFolderNode', () => {
  it('루트(parentId=null)에 추가', () => {
    const result = addFolderNode(sampleTree, makeFolder('c', 'Gamma'), null);
    expect(result).toHaveLength(3);
    expect(result[2].id).toBe('c');
  });
  it('특정 parent 아래 추가', () => {
    const result = addFolderNode(sampleTree, makeFolder('a-3', 'Alpha 3'), 'a');
    const a = findFolderNode(result, 'a');
    expect(a?.children).toHaveLength(3);
    expect(a?.children[2].id).toBe('a-3');
  });
});

describe('addCanvasToFolder / removeCanvasFromFolder', () => {
  it('canvas 추가 후 제거', () => {
    const c = makeCanvas('c1', 'Canvas1');
    const withCanvas = addCanvasToFolder(sampleTree, c, 'a-2');
    expect(findFolderNode(withCanvas, 'a-2')?.canvases).toHaveLength(1);
    const removed = removeCanvasFromFolder(withCanvas, 'c1');
    expect(findFolderNode(removed, 'a-2')?.canvases).toHaveLength(0);
  });
  it('folderId=null은 tree 변경 없음 (no-op)', () => {
    const result = addCanvasToFolder(sampleTree, makeCanvas('c1', 'C'), null);
    expect(result).toBe(sampleTree); // same reference
  });
});

describe('getAllFolderIds', () => {
  it('모든 ID 평탄화', () => {
    expect(getAllFolderIds(sampleTree).sort()).toEqual(['a', 'a-1', 'a-2', 'a-2-1', 'b']);
  });
});

describe('searchInTree', () => {
  it('case-insensitive 부분 일치', () => {
    const r = searchInTree(sampleTree, 'alpha 2');
    expect(r.map((f) => f.id).sort()).toEqual(['a-2', 'a-2-1']);
  });
  it('빈 쿼리 → 모든 노드 매칭', () => {
    expect(searchInTree(sampleTree, '')).toHaveLength(5);
  });
});
