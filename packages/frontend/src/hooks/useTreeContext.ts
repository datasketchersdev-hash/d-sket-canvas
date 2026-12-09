/**
 * useTreeContext — #1273 MVVM ViewModel
 *
 * 트리(폴더/캔버스) 콜백 컨텍스트 ViewModel:
 * - TreeContextValue 인터페이스 (12개 트리 액션 콜백)
 * - React Context 생성
 * - 소비자 훅 useTreeContext() — FolderTreeItem / CanvasTreeItem 등이 사용
 *
 * Provider JSX 컴포넌트는 backward-compat 을 위해
 * src/components/sidebar/TreeContext.tsx 에서 본 모듈을 re-export 한다.
 */

import { createContext, useContext } from 'react';

export interface TreeContextValue {
  onFolderSelect?: (folderId: string | null) => void;
  onCanvasSelect?: (canvasId: string) => void;
  onCreateFolder?: (parentId: string | null) => void;
  onCreateCanvas?: (folderId: string | null) => void;
  onDeleteFolder?: (folderId: string) => void;
  onDeleteCanvas?: (canvasId: string) => void;
  onMoveFolder?: (folderId: string) => void;
  onMoveCanvas?: (canvasId: string) => void;
  onDuplicateCanvas?: (canvasId: string) => void;
  onShareCanvas?: (canvasId: string) => void;
  onExportCanvas?: (canvasId: string) => void;
  onRenameCanvas?: (canvasId: string, newName: string) => void;
}

export const TreeContext = createContext<TreeContextValue>({});

/** 소비자 훅 — 트리 아이템(FolderTreeItem/CanvasTreeItem)에서 콜백 접근 */
export function useTreeContext(): TreeContextValue {
  return useContext(TreeContext);
}
